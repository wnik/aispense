<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\ApiDocs;

use OpenApi\Generator;
use RuntimeException;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Builds the OpenAPI 3.1 document from the attributes in src/. Every context describes its own
 * operations; this class imports none of them, it only scans the directory. Dev only.
 */
final readonly class OpenApiDocumentFactory
{
    public function __construct(
        #[Autowire('%kernel.project_dir%/src')]
        private string $sourceDirectory,
    ) {
    }

    public function create(): string
    {
        $document = (new Generator())
            ->setVersion('3.1.0')
            ->generate([$this->sourceDirectory]);

        if (null === $document) {
            throw new RuntimeException('The OpenAPI document could not be generated.');
        }

        return $document->toJson();
    }
}
