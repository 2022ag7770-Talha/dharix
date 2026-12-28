import type { Metadata, Viewport } from 'next';
import { Providers } from './providers';
import { ServiceWorkerRegistrar } from './service-worker-registrar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Dharix — Retail ERP',
  description: 'Dharix Retail ERP & Point of Sale platform for Pakistani retail stores and multi-branch chains',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#2563eb',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
