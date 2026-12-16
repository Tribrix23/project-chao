import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname),
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: "/index.php", destination: "/", permanent: false },
      { source: "/browse.php", destination: "/browse", permanent: false },
      { source: "/product.php", destination: "/product", permanent: false },
      { source: "/basket.php", destination: "/basket", permanent: false },
      { source: "/checkout.php", destination: "/checkout", permanent: false },
      { source: "/confirmation.php", destination: "/confirmation", permanent: false },
      { source: "/track.php", destination: "/track", permanent: false },
      { source: "/active-requests.php", destination: "/active-requests", permanent: false },
      { source: "/help.php", destination: "/help", permanent: false },
      { source: "/how-to-use.php", destination: "/how-to-use", permanent: false },
      { source: "/privacy.php", destination: "/privacy", permanent: false },
      { source: "/login.php", destination: "/login", permanent: false },
      { source: "/staff.php", destination: "/staff", permanent: false },
      { source: "/admin-login.php", destination: "/admin-login", permanent: false },
      { source: "/admin.php", destination: "/admin", permanent: false },
    ];
  },
};

export default nextConfig;
