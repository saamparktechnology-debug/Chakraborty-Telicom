-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(191) NOT NULL,
    `role` ENUM('ADMIN', 'DSE', 'RETAILER', 'CUSTOMER') NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `shop_name` VARCHAR(191) NULL,
    `phone` VARCHAR(15) NOT NULL,
    `email` VARCHAR(191) NULL,
    `password_hash` VARCHAR(191) NOT NULL,
    `assigned_dse_id` VARCHAR(191) NULL,
    `created_by_id` VARCHAR(191) NULL,
    `address` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `dse_connection_type` ENUM('HOME', 'RETAIL', 'BOTH') NOT NULL DEFAULT 'BOTH',
    `home_connection_rate` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    `retail_connection_rate` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    `product_category_scope` ENUM('DAIRY', 'BEVERAGES', 'BOTH') NOT NULL DEFAULT 'BOTH',
    `email_verified` BOOLEAN NOT NULL DEFAULT false,
    `mfa_enabled` BOOLEAN NOT NULL DEFAULT false,
    `mfa_secret` VARCHAR(191) NULL,
    `failed_login_attempts` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_phone_key`(`phone`),
    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `users_role_idx`(`role`),
    INDEX `users_assigned_dse_id_idx`(`assigned_dse_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` VARCHAR(191) NOT NULL,
    `sku_code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `category` VARCHAR(64) NOT NULL,
    `product_type` ENUM('DAIRY', 'BEVERAGES') NOT NULL DEFAULT 'DAIRY',
    `unit_type` ENUM('Pouch', 'Crate', 'Box', 'Kg') NOT NULL DEFAULT 'Pouch',
    `units_per_crate` INTEGER NOT NULL DEFAULT 24,
    `purchase_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `retailer_price` DECIMAL(12, 2) NOT NULL,
    `customer_price` DECIMAL(12, 2) NOT NULL,
    `gst_percentage` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    `godown_stock_qty` INTEGER NOT NULL DEFAULT 0,
    `image_url` VARCHAR(191) NULL,
    `image_front_url` VARCHAR(191) NULL,
    `image_back_url` VARCHAR(191) NULL,
    `image_left_url` VARCHAR(191) NULL,
    `image_right_url` VARCHAR(191) NULL,
    `is_available` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `products_sku_code_key`(`sku_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dse_stocks` (
    `id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `live_qty` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `dse_stocks_dse_id_idx`(`dse_id`),
    UNIQUE INDEX `dse_stocks_dse_id_product_id_key`(`dse_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NULL,
    `recorded_by_id` VARCHAR(191) NOT NULL,
    `movement_type` ENUM('AMUL_INWARD', 'DSE_ALLOCATION', 'DSE_RETURN', 'RETAILER_SALE_DEDUCTION', 'CUSTOMER_DROP_DEDUCTION') NOT NULL,
    `quantity` INTEGER NOT NULL,
    `godown_balance_after` INTEGER NOT NULL,
    `dse_balance_after` INTEGER NULL,
    `reference_id` VARCHAR(191) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `stock_movements_product_id_created_at_idx`(`product_id`, `created_at`),
    INDEX `stock_movements_dse_id_created_at_idx`(`dse_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retailer_balances` (
    `id` VARCHAR(191) NOT NULL,
    `retailer_id` VARCHAR(191) NOT NULL,
    `current_due` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `retailer_balances_retailer_id_key`(`retailer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_wallets` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `wallet_balance` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_wallets_customer_id_key`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retailer_orders` (
    `id` VARCHAR(191) NOT NULL,
    `invoice_number` VARCHAR(64) NOT NULL,
    `retailer_id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NULL,
    `delivery_date` DATETIME(3) NOT NULL,
    `status` ENUM('INDENTED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'INDENTED',
    `is_gst_bill` BOOLEAN NOT NULL DEFAULT false,
    `previous_due_snapshot` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `taxable_subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `gst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `total_payable` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `paid_upi` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `paid_cash` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `closing_due` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `idempotency_key` VARCHAR(80) NULL,
    `billed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `retailer_orders_invoice_number_key`(`invoice_number`),
    UNIQUE INDEX `retailer_orders_idempotency_key_key`(`idempotency_key`),
    INDEX `retailer_orders_retailer_id_delivery_date_idx`(`retailer_id`, `delivery_date`),
    INDEX `retailer_orders_dse_id_status_idx`(`dse_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `retailer_order_items` (
    `id` VARCHAR(191) NOT NULL,
    `order_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `indented_qty` INTEGER NOT NULL DEFAULT 0,
    `delivered_qty` INTEGER NOT NULL DEFAULT 0,
    `purchase_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `gst_percentage` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    `taxable_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `gst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `line_total` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_subscriptions` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `daily_qty` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('ACTIVE', 'PAUSED') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_subscriptions_customer_id_product_id_key`(`customer_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_skip_days` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `skip_date` DATETIME(3) NOT NULL,
    `reason` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_skip_days_customer_id_skip_date_idx`(`customer_id`, `skip_date`),
    UNIQUE INDEX `customer_skip_days_customer_id_skip_date_key`(`customer_id`, `skip_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_daily_deliveries` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NULL,
    `delivery_date` DATETIME(3) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `delivered_qty` INTEGER NOT NULL,
    `is_gst_bill` BOOLEAN NOT NULL DEFAULT false,
    `gst_percentage` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    `taxable_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `gst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `purchase_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `deducted_amount` DECIMAL(14, 2) NOT NULL,
    `wallet_balance_after` DECIMAL(14, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_daily_deliveries_customer_id_delivery_date_idx`(`customer_id`, `delivery_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_monthly_bills` (
    `id` VARCHAR(191) NOT NULL,
    `bill_number` VARCHAR(64) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `period_start` DATETIME(3) NOT NULL,
    `period_end` DATETIME(3) NOT NULL,
    `is_gst_bill` BOOLEAN NOT NULL DEFAULT false,
    `taxable_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `gst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `deliveries_amount` DECIMAL(14, 2) NOT NULL,
    `topups_amount` DECIMAL(14, 2) NOT NULL,
    `closing_balance` DECIMAL(14, 2) NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customer_monthly_bills_bill_number_key`(`bill_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ledger_transactions` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `recorded_by_id` VARCHAR(191) NOT NULL,
    `entry_type` ENUM('INVOICE_DEBIT', 'PAYMENT_CASH_CREDIT', 'PAYMENT_UPI_CREDIT', 'WALLET_TOPUP_CREDIT', 'DAILY_DELIVERY_DEBIT', 'MANUAL_ADJUSTMENT') NOT NULL,
    `amount` DECIMAL(14, 2) NOT NULL,
    `reference_id` VARCHAR(80) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ledger_transactions_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `ledger_transactions_recorded_by_id_created_at_idx`(`recorded_by_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `auth_sessions` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `refresh_token_hash` VARCHAR(191) NOT NULL,
    `csrf_token` VARCHAR(191) NOT NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `auth_sessions_refresh_token_hash_key`(`refresh_token_hash`),
    INDEX `auth_sessions_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dse_cash_handovers` (
    `id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NOT NULL,
    `received_by_id` VARCHAR(191) NOT NULL,
    `handover_date` DATETIME(3) NOT NULL,
    `expected_cash` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `expected_upi` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `handed_over_cash` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `handed_over_upi` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `shortage_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `reference_no` VARCHAR(80) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dse_cash_handovers_dse_id_handover_date_idx`(`dse_id`, `handover_date`),
    INDEX `dse_cash_handovers_handover_date_idx`(`handover_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dse_stock_return_logs` (
    `id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `recorded_by_id` VARCHAR(191) NOT NULL,
    `return_date` DATETIME(3) NOT NULL,
    `issued_qty` INTEGER NOT NULL DEFAULT 0,
    `sold_qty` INTEGER NOT NULL DEFAULT 0,
    `expected_return_qty` INTEGER NOT NULL DEFAULT 0,
    `actual_returned_qty` INTEGER NOT NULL DEFAULT 0,
    `mismatch_qty` INTEGER NOT NULL DEFAULT 0,
    `is_mismatch` BOOLEAN NOT NULL DEFAULT false,
    `clear_vehicle_stock` BOOLEAN NOT NULL DEFAULT false,
    `reference_id` VARCHAR(80) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dse_stock_return_logs_dse_id_return_date_idx`(`dse_id`, `return_date`),
    INDEX `dse_stock_return_logs_is_mismatch_return_date_idx`(`is_mismatch`, `return_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_one_time_orders` (
    `id` VARCHAR(191) NOT NULL,
    `customer_id` VARCHAR(191) NOT NULL,
    `product_id` VARCHAR(191) NOT NULL,
    `dse_id` VARCHAR(191) NULL,
    `delivery_date` DATETIME(3) NOT NULL,
    `quantity` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('PENDING', 'DELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `is_gst_bill` BOOLEAN NOT NULL DEFAULT false,
    `unit_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `purchase_price` DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    `total_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    `notes` VARCHAR(255) NULL,
    `delivered_at` DATETIME(3) NULL,
    `delivered_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `customer_one_time_orders_customer_id_delivery_date_idx`(`customer_id`, `delivery_date`),
    INDEX `customer_one_time_orders_dse_id_delivery_date_status_idx`(`dse_id`, `delivery_date`, `status`),
    INDEX `customer_one_time_orders_delivery_date_status_idx`(`delivery_date`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_assigned_dse_id_fkey` FOREIGN KEY (`assigned_dse_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_stocks` ADD CONSTRAINT `dse_stocks_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_stocks` ADD CONSTRAINT `dse_stocks_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retailer_balances` ADD CONSTRAINT `retailer_balances_retailer_id_fkey` FOREIGN KEY (`retailer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_wallets` ADD CONSTRAINT `customer_wallets_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retailer_orders` ADD CONSTRAINT `retailer_orders_retailer_id_fkey` FOREIGN KEY (`retailer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retailer_orders` ADD CONSTRAINT `retailer_orders_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retailer_order_items` ADD CONSTRAINT `retailer_order_items_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `retailer_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `retailer_order_items` ADD CONSTRAINT `retailer_order_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_subscriptions` ADD CONSTRAINT `customer_subscriptions_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_subscriptions` ADD CONSTRAINT `customer_subscriptions_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_skip_days` ADD CONSTRAINT `customer_skip_days_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_daily_deliveries` ADD CONSTRAINT `customer_daily_deliveries_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_daily_deliveries` ADD CONSTRAINT `customer_daily_deliveries_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_daily_deliveries` ADD CONSTRAINT `customer_daily_deliveries_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_monthly_bills` ADD CONSTRAINT `customer_monthly_bills_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ledger_transactions` ADD CONSTRAINT `ledger_transactions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ledger_transactions` ADD CONSTRAINT `ledger_transactions_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_cash_handovers` ADD CONSTRAINT `dse_cash_handovers_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_cash_handovers` ADD CONSTRAINT `dse_cash_handovers_received_by_id_fkey` FOREIGN KEY (`received_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_stock_return_logs` ADD CONSTRAINT `dse_stock_return_logs_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_stock_return_logs` ADD CONSTRAINT `dse_stock_return_logs_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dse_stock_return_logs` ADD CONSTRAINT `dse_stock_return_logs_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_one_time_orders` ADD CONSTRAINT `customer_one_time_orders_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_one_time_orders` ADD CONSTRAINT `customer_one_time_orders_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_one_time_orders` ADD CONSTRAINT `customer_one_time_orders_dse_id_fkey` FOREIGN KEY (`dse_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_one_time_orders` ADD CONSTRAINT `customer_one_time_orders_delivered_by_id_fkey` FOREIGN KEY (`delivered_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
