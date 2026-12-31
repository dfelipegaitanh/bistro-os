import type { Metadata } from 'next';
import { LiveStatusBadge } from '@/app/_components/LiveStatusBadge';
import './globals.css';

export const metadata: Metadata = {
  title: 'Bistro OS — Experiencia Gastronómica',
  description: 'Gestión moderna de comandas en tiempo real, tablet de autoservicio y KDS.',
  other: {
    'color-scheme': 'dark',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="dark bg-[#0a0a0c] text-neutral-100">
      <head>
        <meta name="color-scheme" content="dark" />
      </head>
      <body className="min-h-screen bg-[#0a0a0c] text-neutral-200 antialiased selection:bg-amber-500/20 selection:text-amber-300">
        {children}
        {/* TODO (tarjeta #3 Auth/RBAC): restrict visibility to authenticated OWNER/ADMIN sessions */}
        <div className="fixed bottom-4 right-4 z-40 pointer-events-none select-none shadow-lg">
          <LiveStatusBadge enabled className="bg-[#0c0c10]/90 backdrop-blur-md" />
        </div>
      </body>
    </html>
  );
}
