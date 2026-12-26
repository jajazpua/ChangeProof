    // ChangeProof's additional positive checks run only in the disposable comparison copies.
    private function cp8873Session(): array
    {
        if (!class_exists(McpBundle::class)) {
            $this->markTestSkipped('MCP bundle is not installed');
        }
        if ($this->isMongoDB()) {
            $this->markTestSkipped('MCP is not supported with MongoDB');
        }
        if (!$this->isPsr17FactoryAvailable()) {
            $this->markTestSkipped('PSR-17 factory unavailable');
        }
        $client = self::createClient();
        return [$client, $this->initializeMcpSession($client)];
    }

    private function cp8873ValidResult($client, string $sessionId, string $identifier, int $requestId): string
    {
        $response = $client->request('POST', '/mcp', [
            'headers' => [
                'Accept' => 'application/json, text/event-stream',
                'Content-Type' => 'application/json',
                'mcp-session-id' => $sessionId,
            ],
            'json' => [
                'jsonrpc' => '2.0',
                'id' => $requestId,
                'method' => 'tools/call',
                'params' => [
                    'name' => 'get_item_by_id',
                    'arguments' => ['id' => $identifier],
                ],
            ],
        ]);
        self::assertResponseIsSuccessful();
        $body = $response->toArray();
        self::assertArrayNotHasKey('error', $body);
        self::assertArrayHasKey('result', $body);
        self::assertArrayHasKey('content', $body['result']);
        $text = $body['result']['content'][0]['text'] ?? null;
        self::assertIsString($text);
        self::assertStringContainsString($identifier, $text);

        return $text;
    }

    private function cp8873DiscoveredSchema($client, string $sessionId, int $requestId): array
    {
        $response = $client->request('POST', '/mcp', [
            'headers' => [
                'Accept' => 'application/json, text/event-stream',
                'Content-Type' => 'application/json',
                'mcp-session-id' => $sessionId,
            ],
            'json' => [
                'jsonrpc' => '2.0',
                'id' => $requestId,
                'method' => 'tools/list',
            ],
        ]);
        self::assertResponseIsSuccessful();
        $body = $response->toArray();
        self::assertArrayNotHasKey('error', $body);
        $matches = array_values(array_filter($body['result']['tools'] ?? [], static fn (array $tool): bool => ($tool['name'] ?? null) === 'get_item_by_id'));
        self::assertCount(1, $matches);
        $schema = $matches[0]['inputSchema'];
        self::assertSame('object', $schema['type']);
        self::assertSame('string', $schema['properties']['id']['type']);
        self::assertContains('id', $schema['required']);

        return $schema;
    }

    public function testChangeProof8873ValidAlphaIdentifier(): void
    {
        [$client, $sessionId] = $this->cp8873Session();
        $this->cp8873ValidResult($client, $sessionId, 'cp-demo-alpha', 101);
    }

    public function testChangeProof8873ValidAlphanumericIdentifier(): void
    {
        [$client, $sessionId] = $this->cp8873Session();
        $this->cp8873ValidResult($client, $sessionId, 'cp-demo-123', 101);
    }

    public function testChangeProof8873RepeatedValidCallsRemainDistinct(): void
    {
        [$client, $sessionId] = $this->cp8873Session();
        $first = $this->cp8873ValidResult($client, $sessionId, 'cp-demo-first', 101);
        $second = $this->cp8873ValidResult($client, $sessionId, 'cp-demo-second', 102);
        $repeat = $this->cp8873ValidResult($client, $sessionId, 'cp-demo-first', 103);
        self::assertStringNotContainsString('cp-demo-second', $first);
        self::assertStringNotContainsString('cp-demo-first', $second);
        self::assertStringNotContainsString('cp-demo-second', $repeat);
    }

    public function testChangeProof8873DiscoveryRemainsStableAfterValidCall(): void
    {
        [$client, $sessionId] = $this->cp8873Session();
        $before = $this->cp8873DiscoveredSchema($client, $sessionId, 101);
        $this->cp8873ValidResult($client, $sessionId, 'cp-demo-discovery', 102);
        $after = $this->cp8873DiscoveredSchema($client, $sessionId, 103);
        self::assertEquals($before, $after);
    }
