<?php

declare(strict_types=1);

namespace App\Shared\Infrastructure\Persistence\Doctrine;

use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Platforms\AbstractPlatform;
use Doctrine\DBAL\Types\Exception\ValueNotConvertible;
use Doctrine\DBAL\Types\Type;
use Override;

/**
 * MySQL TINYINT (UNSIGNED when the column says so), the storage of int-backed enums.
 */
final class TinyIntType extends Type
{
    public const string NAME = 'tinyint';

    #[Override]
    public function getSQLDeclaration(array $column, AbstractPlatform $platform): string
    {
        return 'TINYINT'.(true === ($column['unsigned'] ?? false) ? ' UNSIGNED' : '');
    }

    #[Override]
    public function convertToPHPValue(mixed $value, AbstractPlatform $platform): ?int
    {
        if (null === $value || \is_int($value)) {
            return $value;
        }
        if (\is_string($value) && ctype_digit($value)) {
            return (int) $value;
        }

        throw ValueNotConvertible::new($value, self::NAME);
    }

    public function getBindingType(): ParameterType
    {
        return ParameterType::INTEGER;
    }
}
