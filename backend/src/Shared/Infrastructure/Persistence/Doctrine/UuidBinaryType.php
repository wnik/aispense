<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Persistence\Doctrine;

use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Platforms\AbstractPlatform;
use Doctrine\DBAL\Types\Exception\InvalidType;
use Doctrine\DBAL\Types\Exception\ValueNotConvertible;
use Doctrine\DBAL\Types\Type;
use Override;
use Symfony\Component\Uid\Uuid;

/**
 * A UUID kept as its canonical text in PHP and as BINARY(16) in MySQL.
 */
final class UuidBinaryType extends Type
{
    public const string NAME = 'uuid_binary';

    #[Override]
    public function getSQLDeclaration(array $column, AbstractPlatform $platform): string
    {
        return $platform->getBinaryTypeDeclarationSQL(['length' => 16, 'fixed' => true]);
    }

    #[Override]
    public function convertToDatabaseValue(mixed $value, AbstractPlatform $platform): ?string
    {
        if (null === $value) {
            return null;
        }
        if (!\is_string($value) || !Uuid::isValid($value)) {
            throw InvalidType::new($value, self::NAME, ['null', 'string']);
        }

        return Uuid::fromString($value)->toBinary();
    }

    #[Override]
    public function convertToPHPValue(mixed $value, AbstractPlatform $platform): ?string
    {
        if (null === $value) {
            return null;
        }
        if (\is_resource($value)) {
            $value = stream_get_contents($value);
        }
        if (!\is_string($value) || 16 !== \strlen($value)) {
            throw ValueNotConvertible::new($value, self::NAME);
        }

        return Uuid::fromBinary($value)->toRfc4122();
    }

    public function getBindingType(): ParameterType
    {
        return ParameterType::BINARY;
    }
}
