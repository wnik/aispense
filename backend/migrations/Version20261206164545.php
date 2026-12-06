<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206164545 extends AbstractMigration
{
    /**
     * The two-level system taxonomy: top-level name => its subcategories, in seed order.
     */
    private const array SYSTEM_TAXONOMY = [
        'transport' => ['fuel', 'public transport', 'parking', 'taxi', 'car service'],
        'housing' => ['rent', 'mortgage', 'renovation', 'furnishing'],
        'utilities' => ['electricity', 'gas', 'water', 'internet', 'phone'],
        'food' => ['groceries', 'restaurants'],
        'health' => ['medicines', 'doctor'],
        'insurance' => ['car insurance', 'home insurance', 'health insurance', 'life insurance'],
        'taxes and fees' => ['taxes', 'bank fees', 'official fees'],
        'personal care' => ['hygiene', 'cosmetics'],
        'children' => ['childcare', 'toys', 'school supplies'],
        'pets' => ['pet food', 'veterinary'],
        'travel' => ['accommodation', 'tickets'],
        'subscriptions' => ['streaming', 'software'],
        'shopping' => ['household goods', 'electronics'],
        'gifts' => [],
        'clothing' => [],
        'entertainment' => [],
        'education' => [],
        'other' => [],
    ];

    /** Fixed UUID v7 prefix of the seeded rows; the last 12 hex digits count up in seed order. */
    private const string SEED_ID_PREFIX = '019380000000700080000000';

    private const string TOP_LEVEL_SCOPE = '00000000000000000000000000000000';

    public function getDescription(): string
    {
        return 'Documents: tables categories (with the 56 seeded system categories), vendors, documents, '
            .'document_items, document_vat_lines, and cache_items for the rate limiters.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE categories (owner_id INT DEFAULT NULL, parent_id BINARY(16) DEFAULT NULL, sibling_scope BINARY(16) NOT NULL, name VARCHAR(50) NOT NULL, created_at DATETIME NOT NULL, id BINARY(16) NOT NULL, INDEX idx_categories_parent_id (parent_id), UNIQUE INDEX uniq_categories_owner_scope_name (owner_id, sibling_scope, name), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('CREATE TABLE documents (owner_id INT NOT NULL, kind TINYINT UNSIGNED NOT NULL COMMENT \'receipt=1, invoice=2, bill=3\', status TINYINT UNSIGNED NOT NULL COMMENT \'details_missing=1, complete=2 (reserved: reading=3, to_review=4)\', idempotency_key BINARY(16) NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, id BINARY(16) NOT NULL, storage_key VARCHAR(64) NOT NULL, size_bytes INT UNSIGNED NOT NULL, media_type TINYINT UNSIGNED NOT NULL COMMENT \'jpeg=1, png=2, pdf=3\', content_sha256 BINARY(32) NOT NULL, original_name VARCHAR(255) DEFAULT NULL, amount_minor BIGINT DEFAULT NULL, currency CHAR(3) DEFAULT NULL, expense_date DATE DEFAULT NULL, vendor_id BINARY(16) DEFAULT NULL, category_id BINARY(16) DEFAULT NULL, document_number VARCHAR(64) DEFAULT NULL, payment_method TINYINT UNSIGNED DEFAULT NULL COMMENT \'cash=1, card=2, transfer=3, other=4\', issue_date DATE DEFAULT NULL, sale_date DATE DEFAULT NULL, due_date DATE DEFAULT NULL, period_from DATE DEFAULT NULL, period_to DATE DEFAULT NULL, pos_street VARCHAR(200) DEFAULT NULL, pos_postal_code VARCHAR(16) DEFAULT NULL, pos_city VARCHAR(100) DEFAULT NULL, pos_country CHAR(2) DEFAULT NULL, buyer_name VARCHAR(200) DEFAULT NULL, buyer_tax_id VARCHAR(32) DEFAULT NULL, buyer_street VARCHAR(200) DEFAULT NULL, buyer_postal_code VARCHAR(16) DEFAULT NULL, buyer_city VARCHAR(100) DEFAULT NULL, buyer_country CHAR(2) DEFAULT NULL, INDEX idx_documents_owner_id (owner_id, id), INDEX idx_documents_owner_status_id (owner_id, status, id), INDEX idx_documents_vendor_id (vendor_id), INDEX idx_documents_category_owner_status (category_id, owner_id, status), UNIQUE INDEX uniq_documents_owner_idempotency (owner_id, idempotency_key), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('CREATE TABLE vendors (owner_id INT NOT NULL, name VARCHAR(200) NOT NULL, name_key VARCHAR(200) NOT NULL, untaxed_name_key VARCHAR(200) DEFAULT NULL, tax_id VARCHAR(32) DEFAULT NULL, created_at DATETIME NOT NULL, id BINARY(16) NOT NULL, street VARCHAR(200) DEFAULT NULL, postal_code VARCHAR(16) DEFAULT NULL, city VARCHAR(100) DEFAULT NULL, country CHAR(2) DEFAULT NULL, INDEX idx_vendors_owner_name_key (owner_id, name_key, id), UNIQUE INDEX uniq_vendors_owner_tax_id (owner_id, tax_id), UNIQUE INDEX uniq_vendors_owner_untaxed_name (owner_id, untaxed_name_key), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('CREATE TABLE document_items (id BINARY(16) NOT NULL, document_id BINARY(16) NOT NULL, position SMALLINT UNSIGNED NOT NULL, description VARCHAR(200) NOT NULL, quantity_milli BIGINT NOT NULL, unit TINYINT UNSIGNED DEFAULT NULL COMMENT \'pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8, service=9, other=10\', unit_price_minor BIGINT NOT NULL, discount_minor BIGINT DEFAULT 0 NOT NULL, line_total_minor BIGINT NOT NULL, vat_rate TINYINT UNSIGNED DEFAULT NULL COMMENT \'23=1, 8=2, 5=3, 0=4, zw=5, np=6\', category_id BINARY(16) DEFAULT NULL, UNIQUE INDEX uniq_document_items_document_position (document_id, position), INDEX idx_document_items_category_id (category_id), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('CREATE TABLE document_vat_lines (id BINARY(16) NOT NULL, document_id BINARY(16) NOT NULL, position TINYINT UNSIGNED NOT NULL, vat_rate TINYINT UNSIGNED NOT NULL COMMENT \'23=1, 8=2, 5=3, 0=4, zw=5, np=6\', net_minor BIGINT NOT NULL, vat_minor BIGINT NOT NULL, gross_minor BIGINT NOT NULL, UNIQUE INDEX uniq_document_vat_lines_document_position (document_id, position), UNIQUE INDEX uniq_document_vat_lines_document_rate (document_id, vat_rate), PRIMARY KEY (id)) DEFAULT CHARACTER SET utf8mb4');
        $this->addSql('CREATE TABLE cache_items (item_id VARBINARY(255) NOT NULL, item_data MEDIUMBLOB NOT NULL, item_lifetime INT UNSIGNED DEFAULT NULL, item_time INT UNSIGNED NOT NULL, PRIMARY KEY (item_id))');
        $this->addSql('ALTER TABLE categories ADD CONSTRAINT fk_categories_parent_id FOREIGN KEY (parent_id) REFERENCES categories (id) ON DELETE RESTRICT');
        $this->addSql('ALTER TABLE documents ADD CONSTRAINT fk_documents_vendor_id FOREIGN KEY (vendor_id) REFERENCES vendors (id) ON DELETE RESTRICT');
        $this->addSql('ALTER TABLE documents ADD CONSTRAINT fk_documents_category_id FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT');
        $this->addSql('ALTER TABLE document_items ADD CONSTRAINT fk_document_items_document_id FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE document_items ADD CONSTRAINT fk_document_items_category_id FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT');
        $this->addSql('ALTER TABLE document_vat_lines ADD CONSTRAINT fk_document_vat_lines_document_id FOREIGN KEY (document_id) REFERENCES documents (id) ON DELETE CASCADE');
        $this->seedSystemCategories();
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE document_vat_lines');
        $this->addSql('DROP TABLE document_items');
        $this->addSql('DROP TABLE documents');
        $this->addSql('DROP TABLE vendors');
        $this->addSql('DELETE FROM categories WHERE parent_id IS NOT NULL');
        $this->addSql('DROP TABLE categories');
        $this->addSql('DROP TABLE cache_items');
    }

    public function isTransactional(): bool
    {
        return false;
    }

    /**
     * Top-level categories first (ids 1..18), then the subcategories (ids 19..56), so a
     * parent always exists before its children and sorting by id gives the seed order.
     */
    private function seedSystemCategories(): void
    {
        $sequence = 0;
        $subcategories = [];
        foreach (self::SYSTEM_TAXONOMY as $name => $children) {
            $parentId = $this->seedId(++$sequence);
            $this->insertSystemCategory($parentId, null, $name);
            foreach ($children as $child) {
                $subcategories[] = [$parentId, $child];
            }
        }
        foreach ($subcategories as [$parentId, $name]) {
            $this->insertSystemCategory($this->seedId(++$sequence), $parentId, $name);
        }
    }

    private function seedId(int $sequence): string
    {
        return self::SEED_ID_PREFIX.\sprintf('%08x', $sequence);
    }

    private function insertSystemCategory(string $id, ?string $parentId, string $name): void
    {
        $this->addSql(
            'INSERT INTO categories (id, owner_id, parent_id, sibling_scope, name, created_at) '
            .'VALUES (UNHEX(?), NULL, UNHEX(?), UNHEX(?), ?, ?)',
            [$id, $parentId, $parentId ?? self::TOP_LEVEL_SCOPE, $name, '2026-12-06 00:00:00'],
        );
    }
}
