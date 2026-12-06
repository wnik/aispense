<?php

declare(strict_types=1);

namespace App\Document\Infrastructure\Persistence\Doctrine;

use App\Shared\Infrastructure\Persistence\Doctrine\TinyIntType;
use App\Shared\Infrastructure\Persistence\Doctrine\UuidBinaryType;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\DBAL\Schema\Table;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Tools\Event\GenerateSchemaEventArgs;
use Doctrine\ORM\Tools\ToolEvents;

/**
 * The part of the Document schema that has no entity: the line tables written through DBAL,
 * and the foreign keys between tables whose entities hold plain ids instead of associations.
 * Keeps the mapping-generated schema equal to the migrations.
 */
#[AsDoctrineListener(event: ToolEvents::postGenerateSchema)]
final class DocumentSchema
{
    public const string ITEMS_TABLE = 'document_items';
    public const string VAT_LINES_TABLE = 'document_vat_lines';

    private const string VAT_RATE_COMMENT = '23=1, 8=2, 5=3, 0=4, zw=5, np=6';

    /**
     * name => [table, column, referenced table, on delete].
     */
    private const array FOREIGN_KEYS = [
        'fk_categories_parent_id' => ['categories', 'parent_id', 'categories', 'RESTRICT'],
        'fk_documents_vendor_id' => ['documents', 'vendor_id', 'vendors', 'RESTRICT'],
        'fk_documents_category_id' => ['documents', 'category_id', 'categories', 'RESTRICT'],
        'fk_document_items_document_id' => [self::ITEMS_TABLE, 'document_id', 'documents', 'CASCADE'],
        'fk_document_items_category_id' => [self::ITEMS_TABLE, 'category_id', 'categories', 'RESTRICT'],
        'fk_document_vat_lines_document_id' => [self::VAT_LINES_TABLE, 'document_id', 'documents', 'CASCADE'],
    ];

    public function postGenerateSchema(GenerateSchemaEventArgs $event): void
    {
        $schema = $event->getSchema();
        if (!$schema->hasTable('documents')) {
            return;
        }
        $this->addItemsTable($schema);
        $this->addVatLinesTable($schema);
        foreach (self::FOREIGN_KEYS as $name => [$table, $column, $referenced, $onDelete]) {
            $schema->getTable($table)->addForeignKeyConstraint($referenced, [$column], ['id'], ['onDelete' => $onDelete], $name);
        }
    }

    private function addItemsTable(Schema $schema): void
    {
        $table = $this->lineTable($schema, self::ITEMS_TABLE, Types::SMALLINT);
        $table->addColumn('description', Types::STRING, ['length' => 200]);
        $table->addColumn('quantity_milli', Types::BIGINT);
        $table->addColumn('unit', TinyIntType::NAME, ['notnull' => false, 'unsigned' => true, 'comment' => 'pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8, service=9, other=10']);
        $table->addColumn('unit_price_minor', Types::BIGINT);
        $table->addColumn('discount_minor', Types::BIGINT, ['default' => 0]);
        $table->addColumn('line_total_minor', Types::BIGINT);
        $table->addColumn('vat_rate', TinyIntType::NAME, ['notnull' => false, 'unsigned' => true, 'comment' => self::VAT_RATE_COMMENT]);
        $table->addColumn('category_id', UuidBinaryType::NAME, ['notnull' => false]);
        $table->addIndex(['category_id'], 'idx_document_items_category_id');
    }

    private function addVatLinesTable(Schema $schema): void
    {
        $table = $this->lineTable($schema, self::VAT_LINES_TABLE, TinyIntType::NAME);
        $table->addColumn('vat_rate', TinyIntType::NAME, ['unsigned' => true, 'comment' => self::VAT_RATE_COMMENT]);
        $table->addColumn('net_minor', Types::BIGINT);
        $table->addColumn('vat_minor', Types::BIGINT);
        $table->addColumn('gross_minor', Types::BIGINT);
        $table->addUniqueIndex(['document_id', 'vat_rate'], 'uniq_document_vat_lines_document_rate');
    }

    private function lineTable(Schema $schema, string $name, string $positionType): Table
    {
        $table = $schema->createTable($name);
        $table->addColumn('id', UuidBinaryType::NAME);
        $table->addColumn('document_id', UuidBinaryType::NAME);
        $table->addColumn('position', $positionType, ['unsigned' => true]);
        $table->setPrimaryKey(['id']);
        $table->addUniqueIndex(['document_id', 'position'], 'uniq_'.$name.'_document_position');

        return $table;
    }
}
