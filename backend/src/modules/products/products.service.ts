import { ProductCategoryScope, ProductType, ProductUnitType, Role } from "@prisma/client";
import { AuthenticatedUser } from "../../middlewares/auth.middleware";
import { prisma } from "../../config/database";
import { Money } from "../../config/money";
import { AppError } from "../../middlewares/error.middleware";

export interface ProductImagePaths {
  imageFrontUrl?: string;
  imageBackUrl?: string;
  imageLeftUrl?: string;
  imageRightUrl?: string;
}

export class ProductsService {
  private serializeProduct(p: {
    id: string;
    skuCode: string;
    name: string;
    category: string;
    productType?: ProductType;
    unitType: ProductUnitType;
    unitsPerCrate: number;
    purchasePrice?: { toString(): string } | null;
    retailerPrice: { toString(): string };
    customerPrice: { toString(): string };
    unregisteredPrice?: { toString(): string } | null;
    teaShopPrice?: { toString(): string } | null;
    gstPercentage?: { toString(): string } | null;
    godownStockQty?: number;
    imageUrl?: string | null;
    imageFrontUrl?: string | null;
    imageBackUrl?: string | null;
    imageLeftUrl?: string | null;
    imageRightUrl?: string | null;
    isAvailable: boolean;
  }) {
    const primaryImage =
      p.imageFrontUrl ||
      p.imageUrl ||
      p.imageBackUrl ||
      p.imageLeftUrl ||
      p.imageRightUrl ||
      null;

    return {
      id: p.id,
      skuCode: p.skuCode,
      name: p.name,
      category: p.category,
      productType: p.productType || ProductType.DAIRY,
      unitType: p.unitType,
      unitsPerCrate: p.unitsPerCrate,
      purchasePrice: p.purchasePrice ? p.purchasePrice.toString() : "0.00",
      retailerPrice: p.retailerPrice.toString(),
      customerPrice: p.customerPrice.toString(),
      unregisteredPrice: p.unregisteredPrice ? p.unregisteredPrice.toString() : "0.00",
      teaShopPrice:
        p.teaShopPrice && Number(p.teaShopPrice.toString()) > 0
          ? p.teaShopPrice.toString()
          : p.unregisteredPrice
            ? p.unregisteredPrice.toString()
            : "0.00",
      gstPercentage: p.gstPercentage ? Number(p.gstPercentage.toString()) : 0,
      godownStockQty: p.godownStockQty ?? 0,
      imageUrl: primaryImage,
      imageFrontUrl: p.imageFrontUrl || null,
      imageBackUrl: p.imageBackUrl || null,
      imageLeftUrl: p.imageLeftUrl || null,
      imageRightUrl: p.imageRightUrl || null,
      isAvailable: p.isAvailable,
    };
  }

  async listProducts(includeUnavailable = true, actor?: AuthenticatedUser) {
    const where: Record<string, unknown> = includeUnavailable
      ? {}
      : { isAvailable: true };

    // Enforce Dairy / Beverages permission scope for DSE and Retailer
    if (
      actor &&
      (actor.role === Role.DSE || actor.role === Role.RETAILER) &&
      actor.productCategoryScope &&
      actor.productCategoryScope !== ProductCategoryScope.BOTH
    ) {
      where.productType =
        actor.productCategoryScope === ProductCategoryScope.BEVERAGES
          ? ProductType.BEVERAGES
          : ProductType.DAIRY;
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: { name: "asc" },
    });
    return products.map((p) => this.serializeProduct(p));
  }

  async createProduct(
    input: {
      skuCode: string;
      name: string;
      category: string;
      productType?: ProductType;
      unitType: ProductUnitType;
      unitsPerCrate: number;
      purchasePrice?: string | number;
      retailerPrice: string | number;
      customerPrice: string | number;
      unregisteredPrice?: string | number;
      teaShopPrice?: string | number;
      gstPercentage?: number;
      godownStockQty?: number;
      isAvailable?: boolean;
    },
    images?: ProductImagePaths,
  ) {
    const existing = await prisma.product.findUnique({
      where: { skuCode: input.skuCode },
    });
    if (existing) {
      throw new AppError(
        409,
        "DUPLICATE_SKU",
        `Product with SKU '${input.skuCode}' already exists.`,
      );
    }

    const purchasePriceStr = Money.toDecimalString(
      Money.toPaise(input.purchasePrice ?? 0),
    );
    const retailerPriceStr = Money.toDecimalString(
      Money.toPaise(input.retailerPrice),
    );
    const customerPriceStr = Money.toDecimalString(
      Money.toPaise(input.customerPrice),
    );
    const resolvedTeaShopRaw =
      input.teaShopPrice !== undefined && Number(input.teaShopPrice) > 0
        ? input.teaShopPrice
        : input.unregisteredPrice ?? 0;
    const teaShopPriceStr = Money.toDecimalString(
      Money.toPaise(resolvedTeaShopRaw),
    );
    const unregisteredPriceStr = teaShopPriceStr;
    const gstPct = Number(input.gstPercentage ?? 0);

    const created = await prisma.product.create({
      data: {
        skuCode: input.skuCode.trim(),
        name: input.name.trim(),
        category: input.category.trim(),
        productType: input.productType || ProductType.DAIRY,
        unitType: input.unitType,
        unitsPerCrate: Number(input.unitsPerCrate || 24),
        purchasePrice: purchasePriceStr,
        retailerPrice: retailerPriceStr,
        customerPrice: customerPriceStr,
        unregisteredPrice: unregisteredPriceStr,
        teaShopPrice: teaShopPriceStr,
        gstPercentage: gstPct.toFixed(2),
        godownStockQty: Math.max(0, Number(input.godownStockQty ?? 0)),
        imageUrl: images?.imageFrontUrl || null,
        imageFrontUrl: images?.imageFrontUrl || null,
        imageBackUrl: images?.imageBackUrl || null,
        imageLeftUrl: images?.imageLeftUrl || null,
        imageRightUrl: images?.imageRightUrl || null,
        isAvailable: input.isAvailable ?? true,
      },
    });

    return this.serializeProduct(created);
  }

  async updateProduct(
    productId: string,
    input: Partial<{
      skuCode: string;
      name: string;
      category: string;
      productType: ProductType;
      unitType: ProductUnitType;
      unitsPerCrate: number;
      purchasePrice: string | number;
      retailerPrice: string | number;
      customerPrice: string | number;
      unregisteredPrice: string | number;
      teaShopPrice: string | number;
      gstPercentage: number;
      godownStockQty: number;
      isAvailable: boolean;
    }>,
    images?: ProductImagePaths,
  ) {
    const existing = await prisma.product.findUnique({
      where: { id: productId },
    });
    if (!existing) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    }

    const data: Record<string, unknown> = {};
    if (input.skuCode !== undefined) data.skuCode = input.skuCode.trim();
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.category !== undefined) data.category = input.category.trim();
    if (input.productType !== undefined) data.productType = input.productType;
    if (input.unitType !== undefined) data.unitType = input.unitType;
    if (input.unitsPerCrate !== undefined)
      data.unitsPerCrate = Number(input.unitsPerCrate);
    if (input.purchasePrice !== undefined) {
      data.purchasePrice = Money.toDecimalString(
        Money.toPaise(input.purchasePrice),
      );
    }
    if (input.retailerPrice !== undefined) {
      data.retailerPrice = Money.toDecimalString(
        Money.toPaise(input.retailerPrice),
      );
    }
    if (input.customerPrice !== undefined) {
      data.customerPrice = Money.toDecimalString(
        Money.toPaise(input.customerPrice),
      );
    }
    if (input.teaShopPrice !== undefined) {
      const tsStr = Money.toDecimalString(Money.toPaise(input.teaShopPrice));
      data.teaShopPrice = tsStr;
      data.unregisteredPrice = tsStr;
    } else if (input.unregisteredPrice !== undefined) {
      const unrStr = Money.toDecimalString(Money.toPaise(input.unregisteredPrice));
      data.unregisteredPrice = unrStr;
      data.teaShopPrice = unrStr;
    }
    if (input.gstPercentage !== undefined) {
      data.gstPercentage = Number(input.gstPercentage).toFixed(2);
    }
    if (input.godownStockQty !== undefined) {
      data.godownStockQty = Math.max(0, Number(input.godownStockQty));
    }
    if (input.isAvailable !== undefined) {
      data.isAvailable = Boolean(input.isAvailable);
    }

    if (images?.imageFrontUrl) {
      data.imageFrontUrl = images.imageFrontUrl;
      data.imageUrl = images.imageFrontUrl;
    }
    if (images?.imageBackUrl) data.imageBackUrl = images.imageBackUrl;
    if (images?.imageLeftUrl) data.imageLeftUrl = images.imageLeftUrl;
    if (images?.imageRightUrl) data.imageRightUrl = images.imageRightUrl;

    const updated = await prisma.product.update({
      where: { id: productId },
      data,
    });

    return this.serializeProduct(updated);
  }
}

export const productsService = new ProductsService();
