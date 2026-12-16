import { NextResponse } from "next/server";
import { ensureSupabaseHydrated } from "@/lib/db";
import { formatPeso, isProductPurchasable } from "@/lib/helpers";
import { getBasketSummary, getProductById } from "@/lib/repositories";
import {
  ensureKioskToken,
  getBasketMap,
  rateLimitCheck,
  setBasketMap,
} from "@/lib/session";

export async function POST(req: Request) {
  const token = await ensureKioskToken();
  if (!rateLimitCheck(`api_basket:${token}`, 40, 60)) {
    return NextResponse.json(
      { ok: false, message: "Too many basket updates. Please wait a moment." },
      { status: 429 }
    );
  }

  try {
    await ensureSupabaseHydrated();
    const body = (await req.json()) as {
      action?: string;
      product_id?: number;
      quantity?: number;
    };

    const action = String(body.action ?? "").trim();
    const productId = Number(body.product_id ?? 0);
    const quantity = Number(body.quantity ?? 1);
    const basketMap = await getBasketMap();

    let ok = true;
    let message = "Basket updated.";

    if (action === "add") {
      const product = getProductById(productId);
      if (!product) {
        return NextResponse.json(
          { ok: false, message: "Product not found." },
          { status: 422 }
        );
      }
      if (!isProductPurchasable(product)) {
        return NextResponse.json(
          {
            ok: false,
            message: `${product.name} is currently out of stock and cannot be added.`,
          },
          { status: 422 }
        );
      }
      const addQty = Math.max(1, Math.trunc(quantity || 1));
      const currentQty = basketMap[productId] ?? 0;
      const desiredQty = currentQty + addQty;
      const maxAllowed = Math.min(99, product.stock_quantity);
      if (desiredQty > maxAllowed) {
        return NextResponse.json(
          {
            ok: false,
            message: `Only ${product.stock_quantity} unit(s) of ${product.name} are currently available.`,
          },
          { status: 422 }
        );
      }
      basketMap[productId] = desiredQty;
      await setBasketMap(basketMap);
      message = `${product.name} added to your basket.`;
    } else if (action === "update") {
      if (quantity <= 0) {
        delete basketMap[productId];
        await setBasketMap(basketMap);
        message = "Item removed from your basket.";
      } else {
        const product = getProductById(productId);
        if (!product || !isProductPurchasable(product)) {
          delete basketMap[productId];
          await setBasketMap(basketMap);
          return NextResponse.json(
            { ok: false, message: "This item is currently out of stock." },
            { status: 422 }
          );
        }
        const safeQty = Math.trunc(quantity);
        if (safeQty > Math.min(99, product.stock_quantity)) {
          return NextResponse.json(
            {
              ok: false,
              message: `Only ${product.stock_quantity} unit(s) of ${product.name} are in stock.`,
            },
            { status: 422 }
          );
        }
        basketMap[productId] = safeQty;
        await setBasketMap(basketMap);
        message = `Updated quantity for ${product.name}.`;
      }
    } else if (action === "remove") {
      delete basketMap[productId];
      await setBasketMap(basketMap);
      message = "Item removed from your basket.";
    } else if (action === "clear") {
      await setBasketMap({});
      message = "Basket cleared.";
    } else {
      ok = false;
      message = "Unknown basket action.";
    }

    const updatedSummary = getBasketSummary(await getBasketMap());

    return NextResponse.json(
      {
        ok,
        message,
        summary: {
          item_count: updatedSummary.item_count,
          line_count: updatedSummary.line_count,
          total_amount: updatedSummary.total_amount,
          total_display: formatPeso(updatedSummary.total_amount),
          has_issues: updatedSummary.has_issues,
          issues: updatedSummary.issues,
          items: updatedSummary.items.map((it) => ({
            ...it,
            unit_price_display: formatPeso(it.price),
            subtotal_display: formatPeso(it.subtotal),
          })),
        },
      },
      { status: ok ? 200 : 422 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: "A server error occurred while updating your basket." },
      { status: 500 }
    );
  }
}
