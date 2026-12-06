<?php

declare(strict_types=1);

namespace App\Document\Application;

use App\Document\Domain\Clock;
use App\Document\Domain\IdGenerator;
use App\Document\Domain\Vendor\Vendor;
use App\Document\Domain\Vendor\VendorDraft;
use App\Document\Domain\Vendor\VendorRepository;
use Psr\Log\LoggerInterface;

/**
 * Returns the owner's vendor with the same tax id (or, without one, the same name) or registers
 * a new one, so a seller is stored once however often it is entered.
 */
final readonly class FindOrCreateVendor
{
    public function __construct(
        private VendorRepository $vendors,
        private IdGenerator $ids,
        private Clock $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @return array{Vendor, bool} the vendor and whether it was created now
     */
    public function resolve(int $ownerId, VendorDraft $draft): array
    {
        [$vendor, $created] = $this->vendors->addOrFindExisting(
            Vendor::register($this->ids->next(), $ownerId, $draft, $this->clock->now()),
        );
        $this->logger->info('vendor.resolved', [
            'vendorId' => $vendor->vendorId(),
            'ownerId' => $ownerId,
            'outcome' => $created ? 'created' : 'existing',
        ]);

        return [$vendor, $created];
    }
}
