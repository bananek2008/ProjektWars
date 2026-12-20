import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ProjektWars API',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pl"><body>{children}</body></html>;
}
