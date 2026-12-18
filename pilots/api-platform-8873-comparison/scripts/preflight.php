<?php
declare(strict_types=1);

require getcwd().'/vendor/autoload.php';

function requireCondition(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

requireCondition(PHP_MAJOR_VERSION === 8 && PHP_MINOR_VERSION === 3, 'Expected PHP 8.3; got '.PHP_VERSION);
requireCondition(getenv('APP_ENV') === 'test', 'APP_ENV must be test (SQLite)');
requireCondition(in_array('sqlite', PDO::getAvailableDrivers(), true), 'PDO SQLite missing');
requireCondition(function_exists('array_first'), 'PHP 8.5 array_first polyfill missing');

$versions = [];
foreach (['mcp/sdk' => '0.9.0', 'symfony/mcp-bundle' => '0.15.0', 'nyholm/psr7' => '1.8.2', 'opis/json-schema' => '2.6.3'] as $package => $expected) {
    $actual = ltrim((string) Composer\InstalledVersions::getPrettyVersion($package), 'v');
    requireCondition($actual === $expected, "$package must be $expected; got $actual");
    $versions[$package] = $actual;
}
$versions['phpunit/phpunit'] = PHPUnit\Runner\Version::id();
requireCondition($versions['phpunit/phpunit'] === '11.5.53', 'Expected PHPUnit 11.5.53');

foreach ([Symfony\AI\McpBundle\McpBundle::class, Mcp\Capability\Discovery\SchemaValidator::class, Mcp\Schema\Extension\Apps\McpApps::class] as $class) {
    requireCondition(class_exists($class), "Missing class: $class");
}
$localClasses = [];
foreach ([ApiPlatform\Mcp\JsonSchema\ToolInputSchemaFactory::class, ApiPlatform\Test\ApiTestCase::class] as $class) {
    $file = (new ReflectionClass($class))->getFileName();
    requireCondition(is_string($file) && str_starts_with((string) realpath($file), realpath('src').DIRECTORY_SEPARATOR), "Not loaded from this variant's src/: $class");
    $localClasses[$class] = realpath($file);
}
$factories = [
    'server_request' => get_class(Http\Discovery\Psr17FactoryDiscovery::findServerRequestFactory()),
    'response' => get_class(Http\Discovery\Psr17FactoryDiscovery::findResponseFactory()),
    'stream' => get_class(Http\Discovery\Psr17FactoryDiscovery::findStreamFactory()),
];
$extensions = [];
foreach (get_loaded_extensions() as $extension) {
    $extensions[$extension] = phpversion($extension);
}
ksort($extensions);
$iniFiles = [];
$loadedIni = php_ini_loaded_file();
if (false !== $loadedIni) {
    $iniFiles[$loadedIni] = hash_file('sha256', $loadedIni);
}
$scannedIni = php_ini_scanned_files();
if (false !== $scannedIni) {
    foreach (preg_split('/,\s*/', trim($scannedIni)) as $file) {
        if ('' !== $file) {
            $iniFiles[$file] = hash_file('sha256', $file);
        }
    }
}
ksort($iniFiles);
echo json_encode([
    'passed' => true,
    'php' => PHP_VERSION,
    'historical_php' => '8.3.37',
    'matches_historical_php_patch' => PHP_VERSION === '8.3.37',
    'php_binary' => PHP_BINARY,
    'php_binary_sha256' => hash_file('sha256', PHP_BINARY),
    'loaded_extensions' => $extensions,
    'ini_file_sha256' => $iniFiles,
    'app_env' => getenv('APP_ENV'),
    'versions' => $versions,
    'psr17_factories' => $factories,
    'local_class_files' => $localClasses,
    'fixture_project_directory' => realpath('tests/Fixtures/app'),
], JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR), PHP_EOL;
