import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // เปิดแคชฝั่งเบราว์เซอร์ช่วงสั้น ๆ ให้กดกลับไปหน้าที่เพิ่งเปิดมาแล้วขึ้นทันที
    staleTimes: { dynamic: 20, static: 180 },
  },
};

export default nextConfig;
