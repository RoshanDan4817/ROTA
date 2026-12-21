import { ClerkProvider } from '@clerk/nextjs';
import type { Metadata } from 'next';
import { Providers } from '@/lib/trpc';
import './globals.css';

export const metadata: Metadata = {
  title: 'The Rosta — On-call rota',
  description: 'Fair, follow-the-sun on-call rotas across time zones.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* Next 16 + Clerk 7: the provider goes inside <body>. */}
        <ClerkProvider appearance={{ variables: { colorPrimary: '#0f766e', borderRadius: '6px', fontSize: '14px' } }}>
          <Providers>{children}</Providers>
        </ClerkProvider>
      </body>
    </html>
  );
}
