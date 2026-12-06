<?php

declare(strict_types=1);

namespace App\Tests\Integration\Support;

use Opis\JsonSchema\Errors\ErrorFormatter;
use Opis\JsonSchema\Validator;
use RuntimeException;

/**
 * The OpenAPI document exactly as the dev environment serves it at GET /api/docs/openapi.json,
 * and a JSON Schema 2020-12 validator (the dialect of OpenAPI 3.1) that resolves pointers into it.
 */
final class OpenApiSpec
{
    public const string DOCUMENT_ID = 'https://aispense.test/openapi.json';
    private const string META_SCHEMA_ID = 'https://spec.openapis.org/oas/3.1/schema/2022-10-07';
    private const string META_SCHEMA_FILE = __DIR__.'/../Shared/OpenApi/oas-3.1-schema.json';

    private static ?string $json = null;
    private static ?Validator $validator = null;

    public static function json(): string
    {
        if (null === self::$json) {
            $response = EnvironmentKernel::request('dev', 'GET', '/api/docs/openapi.json');
            if (200 !== $response->getStatusCode()) {
                throw new RuntimeException(\sprintf('The dev kernel answered %d for the OpenAPI document.', $response->getStatusCode()));
            }
            self::$json = (string) $response->getContent();
        }

        return self::$json;
    }

    /**
     * @return array<mixed>
     */
    public static function document(): array
    {
        $document = json_decode(self::json(), true, flags: \JSON_THROW_ON_ERROR);
        if (!\is_array($document)) {
            throw new RuntimeException('The OpenAPI document is not a JSON object.');
        }

        return $document;
    }

    /**
     * Validates decoded JSON (objects as stdClass) against the schema at a pointer of the document,
     * for example ['paths', '/api/users/me', 'get', 'responses', '200', 'content', 'application/json', 'schema'].
     *
     * @param list<string> $pointer
     *
     * @return string|null the validation errors, or null when the data is valid
     */
    public static function violations(mixed $data, array $pointer): ?string
    {
        return self::errors($data, self::DOCUMENT_ID.'#/'.implode('/', array_map(self::escape(...), $pointer)));
    }

    /**
     * @return string|null the errors of the document against the official OpenAPI 3.1 meta-schema
     */
    public static function metaSchemaViolations(): ?string
    {
        return self::errors(json_decode(self::json(), false, flags: \JSON_THROW_ON_ERROR), self::META_SCHEMA_ID);
    }

    private static function errors(mixed $data, string $schemaUri): ?string
    {
        $result = self::validator()->validate($data, $schemaUri);
        $error = $result->error();
        if (null === $error) {
            return null;
        }

        return json_encode((new ErrorFormatter())->format($error), \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_SLASHES);
    }

    private static function validator(): Validator
    {
        if (null === self::$validator) {
            $validator = new Validator(max_errors: 10);
            $validator->parser()->setDefaultDraftVersion('2020-12');
            // Validate the data as it is: never insert the "default" values of a schema into it.
            $validator->parser()->setOption('allowDefaults', false);
            $resolver = $validator->resolver();
            if (null === $resolver) {
                throw new RuntimeException('The JSON Schema validator has no resolver.');
            }
            $resolver->registerRaw(self::json(), self::DOCUMENT_ID);
            $resolver->registerRaw(self::metaSchema(), self::META_SCHEMA_ID);
            self::$validator = $validator;
        }

        return self::$validator;
    }

    /**
     * The official meta-schema with its `"$dynamicRef": "#meta"` written as `"$ref": "#/$defs/schema"`.
     * Without a dialect extension the dynamic reference always resolves to that definition, but
     * opis/json-schema resolves it to the root of the meta-schema instead.
     */
    private static function metaSchema(): string
    {
        $metaSchema = file_get_contents(self::META_SCHEMA_FILE);
        if (false === $metaSchema) {
            throw new RuntimeException('The OpenAPI 3.1 meta-schema cannot be read.');
        }

        return str_replace('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"', $metaSchema);
    }

    /**
     * A JSON pointer segment in a URI fragment (RFC 6901 §6): "~" and "/" escaped, then
     * percent-encoded, so that a path template such as /api/documents/{id} is a valid URI.
     */
    private static function escape(string $segment): string
    {
        return rawurlencode(str_replace(['~', '/'], ['~0', '~1'], $segment));
    }
}
