import type { Metadata } from 'next';
import '@/tripin/styles/tripin.css';
import '@/tripin/styles/tripin-cloud.css';
import '@/tripin/styles/tripin-journal.css';
import '@/tripin/styles/tripin-compact.css';
import { TripinShell } from '@/tripin/components/TripinShell';

export const metadata: Metadata = {
  title: '旅點 TRIPIN｜每一站，都不錯過。',
  description: '收藏想買、想吃、想去的地方，旅途中靠近店家時提醒你。',
  referrer: 'no-referrer',
};

export default function TripinLayout({ children }: { children: React.ReactNode }) {
  return <TripinShell>{children}</TripinShell>;
}
