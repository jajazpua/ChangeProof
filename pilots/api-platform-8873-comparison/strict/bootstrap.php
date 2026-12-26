<?php

declare(strict_types=1);

use ApiPlatform\Metadata\Util\ReflectionClassRecursiveIterator;
use ApiPlatform\Symfony\Bundle\DependencyInjection\Compiler\AttributeFilterPass;
use ApiPlatform\Tests\Fixtures\TestBundle\ApiResource;
use ApiPlatform\Tests\Fixtures\TestBundle\Entity\McpBook;
use ApiPlatform\Tests\Functional\McpTest;
use Symfony\Component\Config\Loader\LoaderInterface;
use Symfony\Component\DependencyInjection\Compiler\CompilerPassInterface;
use Symfony\Component\DependencyInjection\Compiler\PassConfig;
use Symfony\Component\DependencyInjection\ContainerBuilder;

require getcwd().'/tests/Fixtures/app/bootstrap.php';
require getcwd().'/tests/Fixtures/app/StrictBaseKernel.php';

// Run the original filter compiler against the active MCP resources only.
// All other compiler passes must see the original resource directories.
final class RestoreMcpDirectories implements CompilerPassInterface
{
    public const PARAMETER = 'api_platform.resource_class_directories';
    public array $original;
    public array $resources;

    public function process(ContainerBuilder $container): void
    {
        $container->setParameter(self::PARAMETER, $this->original);
        if ($container->getParameter(self::PARAMETER) !== $this->original) {
            throw new RuntimeException('Resource directories were not restored');
        }

        $json = json_encode([
            'resources' => $this->resources,
            'restored' => true,
            'control' => in_array(ApiResource\AgentApi::class, $this->resources, true),
        ], JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT)."\n";
        if (file_put_contents(getcwd().'/.strict-scan.json', $json) !== strlen($json)) {
            throw new RuntimeException('Failed to record the strict MCP scan');
        }
    }
}

final class ScopeMcpDirectories implements CompilerPassInterface
{
    private const RESOURCES = [
        ApiResource\McpToolAttribute::class,
        ApiResource\McpToolWithUriVariables::class,
        McpBook::class,
        ApiResource\McpTools::class,
        ApiResource\McpWithMarkdown::class,
        ApiResource\McpResourceExample::class,
        ApiResource\McpAppExample::class,
    ];

    public function __construct(private readonly RestoreMcpDirectories $restore) {}

    public function process(ContainerBuilder $container): void
    {
        $passes = $container->getCompilerPassConfig()->getBeforeOptimizationPasses();
        $index = array_search($this, $passes, true);
        if (false === $index || !(($passes[$index + 1] ?? null) instanceof AttributeFilterPass)
            || ($passes[$index + 2] ?? null) !== $this->restore) {
            throw new RuntimeException('Unexpected filter compiler order');
        }

        $root = getcwd();
        $resources = McpTest::getResources();
        if ($resources !== self::RESOURCES || $resources !== (require $root.'/tests/Fixtures/app/var/resources.php')) {
            throw new RuntimeException('Unexpected MCP resource set');
        }
        $control = getenv('EXTRA_FILTER_CONTROL');
        if ('1' === $control) {
            $resources[] = ApiResource\AgentApi::class;
        } elseif (false !== $control && '0' !== $control) {
            throw new RuntimeException('Invalid filter control flag');
        }

        $scope = $root.'/.mcp-filter-scan';
        if (file_exists($root.'/.strict-scan.json') || !mkdir($scope, 0700)) {
            throw new RuntimeException('Strict MCP requires a fresh checkout');
        }
        foreach ($resources as $i => $class) {
            $path = (new ReflectionClass($class))->getFileName();
            if (!$path || !str_starts_with($path, $root.'/tests/Fixtures/TestBundle/')
                || !symlink($path, $scope.'/'.$i.'.php')) {
                throw new RuntimeException('Invalid fixture source for '.$class);
            }
        }
        $scanned = ReflectionClassRecursiveIterator::getReflectionClassesFromDirectories([$scope]);
        if (count($scanned) !== count($resources) || array_diff($resources, array_keys($scanned))) {
            throw new RuntimeException('Filter scanner did not discover the expected classes');
        }
        $this->restore->resources = $resources;
        $this->restore->original = $container->getParameter(RestoreMcpDirectories::PARAMETER);
        $container->setParameter(RestoreMcpDirectories::PARAMETER, [$scope]);
    }
}

final class StrictMcpKernel extends StrictBaseKernel
{
    protected function configureContainer(ContainerBuilder $c, LoaderInterface $loader): void
    {
        parent::configureContainer($c, $loader);
        // Pin Symfony 7.4's constructor behavior. Keep automatic profile collection off.
        $c->loadFromExtension('framework', [
            'property_info' => ['with_constructor_extractor' => false],
            'profiler' => ['collect_serializer_data' => true],
        ]);
    }

    protected function build(ContainerBuilder $container): void
    {
        parent::build($container);
        // The pinned ApiPlatformBundle has already registered AttributeFilterPass at 101.
        $restore = new RestoreMcpDirectories();
        $container->addCompilerPass(new ScopeMcpDirectories($restore), PassConfig::TYPE_BEFORE_OPTIMIZATION, 102);
        $container->addCompilerPass($restore, PassConfig::TYPE_BEFORE_OPTIMIZATION, 101);
    }
}

$_SERVER['KERNEL_CLASS'] = $_ENV['KERNEL_CLASS'] = StrictMcpKernel::class;
