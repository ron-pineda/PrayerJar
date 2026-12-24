import type { CSSProperties, ReactNode } from 'react';
import { Body, Button, Container, Head, Heading, Html, Img, Link, Preview, Section, Text } from '@react-email/components';

export const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://prayerjar.org';

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const INK = '#2b211b';
const SOFT = '#6b5b50';
const CLAY = '#9a4a12';

export function Words({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <Text style={{ fontFamily: SERIF, fontSize: large ? '21px' : '18px', lineHeight: '1.55', color: INK, margin: '0 0 20px', whiteSpace: 'pre-wrap' }}>
      {children}
    </Text>
  );
}

export function Line({ children, soft = false }: { children: ReactNode; soft?: boolean }) {
  return <Text style={{ fontSize: soft ? '15px' : '17px', lineHeight: '1.6', color: soft ? SOFT : INK, margin: '0 0 18px' }}>{children}</Text>;
}

const BUTTON: CSSProperties = { display: 'inline-block', borderRadius: '8px', padding: '14px 22px', fontSize: '16px', fontWeight: 600, textDecoration: 'none', margin: '4px 10px 10px 0' };

export function MainButton({ href, children }: { href: string; children: ReactNode }) {
  return <Button href={href} style={{ ...BUTTON, backgroundColor: CLAY, color: '#ffffff' }}>{children}</Button>;
}

export function OtherButton({ href, children }: { href: string; children: ReactNode }) {
  return <Button href={href} style={{ ...BUTTON, backgroundColor: '#ffffff', color: CLAY, boxShadow: `inset 0 0 0 1px ${CLAY}` }}>{children}</Button>;
}

/** Every email we send to people who pray or ask for prayer. */
export function Layout({
  preview,
  title,
  stopUrl,
  children,
}: {
  /** Shown beside the subject in an inbox, where others may see it: never what someone confided. */
  preview: string;
  title: string;
  /** Left out only for emails someone has just asked for, such as a sign-in link. */
  stopUrl?: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: '#f1e9e1', fontFamily: SANS, margin: 0, padding: '24px 12px' }}>
        <Container style={{ maxWidth: '520px', margin: '0 auto', backgroundColor: '#ffffff', borderRadius: '16px', padding: '32px 28px' }}>
          <Link href={BASE_URL} style={{ color: SOFT, fontSize: '15px', fontWeight: 600, textDecoration: 'none' }}>
            <Img src={`${BASE_URL}/email-assets/prayer-jar-mark.png`} alt="" width="24" height="24" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '8px' }} />
            Prayer Jar
          </Link>
          <Heading as="h1" style={{ fontSize: '28px', lineHeight: '1.2', fontWeight: 600, color: INK, margin: '26px 0 18px' }}>{title}</Heading>
          {children}
        </Container>
        {stopUrl && (
          <Section style={{ maxWidth: '520px', margin: '0 auto', textAlign: 'center' }}>
            <Text style={{ fontSize: '14px', lineHeight: '1.6', color: SOFT, margin: '18px 0 0' }}>
              You get this because you have an account at Prayer Jar.{' '}
              <Link href={stopUrl} style={{ color: SOFT, textDecoration: 'underline' }}>Stop these emails</Link>
            </Text>
          </Section>
        )}
      </Body>
    </Html>
  );
}
