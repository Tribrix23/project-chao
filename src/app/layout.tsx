import type { Metadata } from "next";
import "../styles/style.css";
import "../styles/accessibility.css";
import { APP_NAME } from "@/lib/config";
import { getBasketMap, getPreferences } from "@/lib/session";
import { getBasketSummary } from "@/lib/repositories";
import { AccessibilityProvider } from "@/components/AccessibilityProvider";

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "SmartAssist — Intelligent Accessibility Assistance & Product Retrieval System",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const prefs = await getPreferences();
  const basketMap = await getBasketMap();
  const basket = getBasketSummary(basketMap);

  return (
    <html
      lang="en"
      data-text-size={prefs.textSize}
      data-contrast={prefs.highContrast ? "high" : "normal"}
      data-colorblind={prefs.colorblindMode ? "on" : "off"}
      data-tts={prefs.ttsMode ? "on" : "off"}
    >
      <body>
        <AccessibilityProvider
          initialPrefs={prefs}
          initialBasketCount={basket.item_count}
        >
          {children}
        </AccessibilityProvider>
      </body>
    </html>
  );
}
