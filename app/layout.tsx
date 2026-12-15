import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: '現場点呼 メンバー用',
  manifest: '/manifest.webmanifest',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="ja"><body>{children}</body></html>);
}
