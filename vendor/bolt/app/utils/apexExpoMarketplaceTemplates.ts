/*
 * Apex curated Expo Go marketplace templates.
 *
 * These are Apex-owned, text-only scaffolds adapted from generic public UI
 * patterns. No third-party source code is copied into the workbench. Upstream
 * projects are credited in each template README and in the marketplace UI.
 * Every screen stays inside Expo Go's managed runtime: React Native primitives,
 * Expo Router, and no custom native modules.
 */
import type { ApexTemplateFile } from './expoTemplate';
import { APEX_EXPO_TEMPLATE_FILES } from './expoTemplate';
import { APEX_DESIGN_MD } from '~/lib/common/apexRulebook';
import type { Template } from '~/types/template';

const APEX_MARKET_TEMPLATE_PROMPT = `Apex opened this curated template from the Template Marketplace. Treat every file as real and already present in the active project.

Read the relevant files first. Adapt and upgrade the existing screens instead of recreating the scaffold, switching stacks, or replacing working dependencies unless the user asks. Keep the project Expo Go compatible: use React Native primitives and managed Expo packages only, with no custom native modules. When the user asks for Expo Go or a phone QR, run the app and use Apex's Expo Go QR tool rather than describing a QR code.`;

const file = (path: string, content: string): ApexTemplateFile => ({
  name: path.split('/').pop() || path,
  path,
  content,
});

const json = (value: Record<string, unknown>) => `${JSON.stringify(value, null, 2)}\n`;

const withApexInstructions = (files: ApexTemplateFile[], focus: string): ApexTemplateFile[] => [
  ...files.filter((item) => !['.bolt/prompt', '.gitignore', 'DESIGN.md'].includes(item.path)),
  file(
    '.bolt/prompt',
    [
      APEX_MARKET_TEMPLATE_PROMPT,
      'The Apex Design + Engineering Rulebook is in DESIGN.md at the project root. Read it before changing UI or data code and keep it current when tokens change.',
      `Marketplace template focus: ${focus}`,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n',
  ),
  file('DESIGN.md', APEX_DESIGN_MD),
  file('.gitignore', 'node_modules\n.expo\ndist\nbuild\n.env\n.env.local\n.DS_Store\n'),
];

const themeFile = file(
  'src/theme.ts',
  `export const APEX_THEME = {
  bg: '#080B1A',
  surface: 'rgba(255,255,255,0.07)',
  surfaceStrong: 'rgba(255,255,255,0.12)',
  border: 'rgba(255,255,255,0.14)',
  text: '#F8FAFF',
  muted: '#A9B6D8',
  accent: '#9B7BFF',
  accentSoft: '#C4B5FD',
  mint: '#4ADE80',
  cyan: '#67E8F9',
  danger: '#FB7185',
} as const;
`,
);

const baseFiles = (
  name: string,
  slug: string,
  focus: string,
  extras: ApexTemplateFile[],
  { serverScript = false }: { serverScript?: boolean } = {},
): ApexTemplateFile[] => {
  const paths = new Set(extras.map((item) => item.path));

  const base = APEX_EXPO_TEMPLATE_FILES.filter(
    (item) => !paths.has(item.path) && !['.bolt/prompt', '.gitignore', 'DESIGN.md', 'README.md'].includes(item.path),
  ).map((item) => {
    if (item.path === 'package.json') {
      const pkg = JSON.parse(item.content) as { name?: string; scripts?: Record<string, string> };

      return file(
        'package.json',
        json({
          ...pkg,
          name: slug,
          scripts: serverScript ? { ...(pkg.scripts ?? {}), server: 'node server/index.mjs' } : (pkg.scripts ?? {}),
        }),
      );
    }

    if (item.path === 'app.json') {
      const config = JSON.parse(item.content) as { expo: Record<string, unknown> };

      return file(
        'app.json',
        json({
          ...config,
          expo: { ...config.expo, name, slug },
        }),
      );
    }

    return item;
  });

  return withApexInstructions([...base, themeFile, ...extras], focus);
};

const glassFiles = baseFiles(
  'Apex Glass Launch',
  'apex-glass-launch',
  'Glassmorphism launch screen, decorative depth, feature cards, and an onboarding handoff. Keep screens translucent and Expo Go safe.',
  [
    file(
      'app/(tabs)/index.tsx',
      `import { Link } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

const FEATURES = [
  { mark: '✦', title: 'Prompt to product', copy: 'Turn a thought into a working screen in seconds.' },
  { mark: '◇', title: 'Live on device', copy: 'Scan the Apex QR and keep iterating in Expo Go.' },
  { mark: '◈', title: 'Review first', copy: 'Every agent change stays visible before you keep it.' },
];

export default function GlassLaunchScreen() {
  return (
    <View style={styles.root}>
      <View style={styles.glowTop} pointerEvents="none" />
      <View style={styles.glowBottom} pointerEvents="none" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.brand}>
          <View style={styles.brandMark}>
            <Text style={styles.brandGlyph}>A</Text>
          </View>
          <Text style={styles.brandName}>Apex Glass</Text>
        </View>

        <Text style={styles.eyebrow}>DESIGN · SHIP · REPEAT</Text>
        <Text style={styles.title}>Ideas look better in motion.</Text>
        <Text style={styles.body}>
          A polished Expo Go launch surface with depth, light, and room for your product story. Ask Apex to rename it,
          swap the palette, or add your first real screen.
        </Text>

        <Link href="/onboarding" asChild>
          <TouchableOpacity style={styles.primaryButton} activeOpacity={0.88}>
            <Text style={styles.primaryLabel}>Start the experience</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/(tabs)/explore" asChild>
          <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.88}>
            <Text style={styles.secondaryLabel}>See what is inside</Text>
          </TouchableOpacity>
        </Link>

        <View style={styles.features}>
          {FEATURES.map((feature) => (
            <View key={feature.title} style={styles.card}>
              <Text style={styles.cardMark}>{feature.mark}</Text>
              <Text style={styles.cardTitle}>{feature.title}</Text>
              <Text style={styles.cardCopy}>{feature.copy}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  glowTop: {
    position: 'absolute',
    top: -140,
    right: -90,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(155,123,255,0.28)',
  },
  glowBottom: {
    position: 'absolute',
    bottom: -180,
    left: -110,
    width: 380,
    height: 380,
    borderRadius: 190,
    backgroundColor: 'rgba(103,232,249,0.14)',
  },
  content: { padding: 24, paddingTop: 64, paddingBottom: 48 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 44 },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.surfaceStrong,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  brandGlyph: { color: APEX_THEME.accentSoft, fontWeight: '800', fontSize: 18 },
  brandName: { color: APEX_THEME.text, fontWeight: '700', fontSize: 15 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  title: { color: APEX_THEME.text, fontSize: 38, lineHeight: 44, fontWeight: '800', marginTop: 12 },
  body: { color: APEX_THEME.muted, fontSize: 15, lineHeight: 23, marginTop: 16 },
  primaryButton: {
    marginTop: 28,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: APEX_THEME.accent,
    shadowColor: APEX_THEME.accent,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 8,
  },
  primaryLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  secondaryButton: { marginTop: 10, borderRadius: 16, paddingVertical: 13, alignItems: 'center' },
  secondaryLabel: { color: APEX_THEME.accentSoft, fontWeight: '600', fontSize: 14 },
  features: { marginTop: 42, gap: 12 },
  card: {
    borderRadius: 20,
    padding: 18,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  cardMark: { color: APEX_THEME.accentSoft, fontSize: 22, marginBottom: 8 },
  cardTitle: { color: APEX_THEME.text, fontSize: 16, fontWeight: '700' },
  cardCopy: { color: APEX_THEME.muted, fontSize: 13, lineHeight: 19, marginTop: 6 },
});
`,
    ),
    file(
      'app/onboarding.tsx',
      `import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

const SLIDES = [
  { mark: '✦', title: 'Start with a feeling', copy: 'Describe the product you want. Apex shapes the first working version.' },
  { mark: '◇', title: 'See it on your phone', copy: 'Open Expo Go, scan the Apex QR, and test the real thing.' },
  { mark: '◈', title: 'Keep what you love', copy: 'Ask Apex to refine, extend, or connect every screen.' },
];

export default function OnboardingScreen() {
  const [step, setStep] = useState(0);
  const slide = SLIDES[step];

  return (
    <View style={styles.root}>
      <View style={styles.orb} pointerEvents="none" />
      <View style={styles.top}>
        <Text style={styles.step}>0{step + 1} / 0{SLIDES.length}</Text>
        <Link href="/" asChild>
          <TouchableOpacity>
            <Text style={styles.skip}>Skip</Text>
          </TouchableOpacity>
        </Link>
      </View>

      <View style={styles.center}>
        <View style={styles.markWrap}>
          <Text style={styles.mark}>{slide.mark}</Text>
        </View>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.copy}>{slide.copy}</Text>
      </View>

      <View style={styles.dots}>
        {SLIDES.map((item, index) => (
          <View key={item.title} style={[styles.dot, index === step && styles.dotActive]} />
        ))}
      </View>

      {step < SLIDES.length - 1 ? (
        <TouchableOpacity style={styles.button} activeOpacity={0.9} onPress={() => setStep(step + 1)}>
          <Text style={styles.buttonLabel}>Continue</Text>
        </TouchableOpacity>
      ) : (
        <Link href="/" asChild>
          <TouchableOpacity style={styles.button} activeOpacity={0.9}>
            <Text style={styles.buttonLabel}>Build with Apex</Text>
          </TouchableOpacity>
        </Link>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, padding: 24, paddingTop: 64, paddingBottom: 48 },
  orb: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    top: 120,
    alignSelf: 'center',
    backgroundColor: 'rgba(155,123,255,0.18)',
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  step: { color: APEX_THEME.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  skip: { color: APEX_THEME.accentSoft, fontSize: 13, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  markWrap: {
    width: 96,
    height: 96,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.surfaceStrong,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  mark: { color: APEX_THEME.accentSoft, fontSize: 42 },
  title: { color: APEX_THEME.text, fontSize: 30, fontWeight: '800', textAlign: 'center', marginTop: 30 },
  copy: { color: APEX_THEME.muted, fontSize: 15, lineHeight: 23, textAlign: 'center', marginTop: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 28 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: APEX_THEME.surfaceStrong },
  dotActive: { width: 24, backgroundColor: APEX_THEME.accent },
  button: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', backgroundColor: APEX_THEME.accent },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
`,
    ),
    file(
      'README.md',
      `# Apex Glass Launch

A glassmorphism-style Expo Go launch screen with a three-step onboarding flow.

## What is inside
- Translucent cards, depth glows, and a launch CTA on \`app/(tabs)/index.tsx\`
- Onboarding carousel on \`app/onboarding.tsx\`
- Shared palette in \`src/theme.ts\`

## Pattern credits
- expo/examples — MIT — https://github.com/expo/examples
- lemuayala/glass-ui — MIT — https://github.com/lemuayala/glass-ui

Apex adapted generic layout and visual patterns only. No third-party source was copied.

Ask Apex: "Rename this to Lumio, switch the accent to emerald, and add a pricing card."
`,
    ),
  ],
);

const loginFiles = baseFiles(
  'Apex Login',
  'apex-login',
  'Premium login, signup, and OTP handoff screens with validated inputs and a reusable auth shell. Keep auth local until the user connects a provider.',
  [
    file(
      'src/components/AuthShell.tsx',
      `import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function AuthShell({ eyebrow, title, subtitle, children }: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.root}>
      <View style={styles.glow} pointerEvents="none" />
      <View style={styles.card}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, justifyContent: 'center', padding: 20 },
  glow: {
    position: 'absolute',
    top: -120,
    left: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(155,123,255,0.22)',
  },
  card: {
    borderRadius: 26,
    padding: 24,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 11, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 30, fontWeight: '800', marginTop: 10 },
  subtitle: { color: APEX_THEME.muted, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 22 },
});
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AuthShell } from '@/src/components/AuthShell';
import { APEX_THEME } from '@/src/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const valid = email.includes('@') && password.length >= 6;

  return (
    <AuthShell eyebrow="APEX · SECURE ACCESS" title="Welcome back" subtitle="Sign in to continue building. This screen is a local UI shell; connect a provider when you are ready.">
      <Text style={styles.label}>Email</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        placeholderTextColor={APEX_THEME.muted}
        keyboardType="email-address"
        autoCapitalize="none"
        style={styles.input}
      />

      <View style={styles.labelRow}>
        <Text style={styles.label}>Password</Text>
        <TouchableOpacity onPress={() => setVisible(!visible)}>
          <Text style={styles.link}>{visible ? 'Hide' : 'Show'}</Text>
        </TouchableOpacity>
      </View>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="At least 6 characters"
        placeholderTextColor={APEX_THEME.muted}
        secureTextEntry={!visible}
        style={styles.input}
      />

      <Link href="/otp" asChild>
        <TouchableOpacity>
          <Text style={[styles.link, styles.forgot]}>Forgot password?</Text>
        </TouchableOpacity>
      </Link>

      <TouchableOpacity style={[styles.button, !valid && styles.buttonDisabled]} disabled={!valid} activeOpacity={0.9}>
        <Text style={styles.buttonLabel}>Continue</Text>
      </TouchableOpacity>

      <View style={styles.divider}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.socials}>
        <TouchableOpacity style={styles.social}>
          <Text style={styles.socialLabel}>G</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.social}>
          <Text style={styles.socialLabel}>A</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.social}>
          <Text style={styles.socialLabel}>⊕</Text>
        </TouchableOpacity>
      </View>

      <Link href="/signup" asChild>
        <TouchableOpacity style={styles.footer}>
          <Text style={styles.footerText}>New here? </Text>
          <Text style={styles.link}>Create an account</Text>
        </TouchableOpacity>
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  label: { color: APEX_THEME.text, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 14,
  },
  link: { color: APEX_THEME.accentSoft, fontSize: 12, fontWeight: '600' },
  forgot: { marginTop: 12, alignSelf: 'flex-end' },
  button: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 22, backgroundColor: APEX_THEME.accent },
  buttonDisabled: { opacity: 0.5 },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 22 },
  dividerLine: { flex: 1, height: 1, backgroundColor: APEX_THEME.border },
  dividerText: { color: APEX_THEME.muted, fontSize: 11 },
  socials: { flexDirection: 'row', gap: 10 },
  social: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  socialLabel: { color: APEX_THEME.text, fontWeight: '700', fontSize: 16 },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 24 },
  footerText: { color: APEX_THEME.muted, fontSize: 13 },
});
`,
    ),
    file(
      'app/signup.tsx',
      `import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AuthShell } from '@/src/components/AuthShell';
import { APEX_THEME } from '@/src/theme';

export default function SignupScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const ready = name.trim().length > 1 && email.includes('@');

  return (
    <AuthShell eyebrow="APEX · CREATE ACCOUNT" title="Start building" subtitle="Create your local account shell. Apex can connect a real provider later.">
      <Text style={styles.label}>Name</Text>
      <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={APEX_THEME.muted} style={styles.input} />
      <Text style={[styles.label, styles.second]}>Email</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        placeholderTextColor={APEX_THEME.muted}
        keyboardType="email-address"
        autoCapitalize="none"
        style={styles.input}
      />
      <TouchableOpacity style={[styles.button, !ready && styles.disabled]} disabled={!ready}>
        <Text style={styles.buttonLabel}>Create account</Text>
      </TouchableOpacity>
      <Link href="/" asChild>
        <TouchableOpacity style={styles.footer}>
          <Text style={styles.link}>Back to sign in</Text>
        </TouchableOpacity>
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  label: { color: APEX_THEME.text, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  second: { marginTop: 16 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 14,
  },
  button: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 24, backgroundColor: APEX_THEME.accent },
  disabled: { opacity: 0.5 },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  footer: { alignItems: 'center', marginTop: 20 },
  link: { color: APEX_THEME.accentSoft, fontSize: 13, fontWeight: '600' },
});
`,
    ),
    file(
      'app/otp.tsx',
      `import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { AuthShell } from '@/src/components/AuthShell';
import { APEX_THEME } from '@/src/theme';

export default function LoginOtpScreen() {
  const [code, setCode] = useState('');
  const ready = code.length === 6;

  return (
    <AuthShell eyebrow="APEX · VERIFY" title="Check your inbox" subtitle="Enter the 6-digit code to continue. This is a UI shell; Apex can wire it to your provider.">
      <TextInput
        value={code}
        onChangeText={(value) => setCode(value.replace(/\\D/g, '').slice(0, 6))}
        placeholder="000000"
        placeholderTextColor={APEX_THEME.muted}
        keyboardType="numeric"
        style={styles.input}
      />
      <TouchableOpacity style={[styles.button, !ready && styles.disabled]} disabled={!ready}>
        <Text style={styles.buttonLabel}>Verify and continue</Text>
      </TouchableOpacity>
      <Link href="/" asChild>
        <TouchableOpacity style={styles.footer}>
          <Text style={styles.link}>Back to sign in</Text>
        </TouchableOpacity>
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 15,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
  },
  button: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 22, backgroundColor: APEX_THEME.accent },
  disabled: { opacity: 0.5 },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  footer: { alignItems: 'center', marginTop: 20 },
  link: { color: APEX_THEME.accentSoft, fontSize: 13, fontWeight: '600' },
});
`,
    ),
    file(
      'README.md',
      `# Apex Login

A polished Expo Go auth shell with login, signup, and OTP screens.

## What is inside
- \`app/(tabs)/index.tsx\` — login with inline validation and show/hide password
- \`app/signup.tsx\` — signup shell
- \`app/otp.tsx\` — verification handoff
- \`src/components/AuthShell.tsx\` — shared glass card

## Pattern credits
- gluestack/gluestack-ui — MIT — https://github.com/gluestack/gluestack-ui
- founded-labs/react-native-reusables — MIT — https://github.com/founded-labs/react-native-reusables

No hosted auth control plane or provider code is included. Ask Apex: "Connect this to Supabase email OTP and keep the same design."
`,
    ),
  ],
);

const otpFiles = baseFiles(
  'Apex OTP Verify',
  'apex-otp-verify',
  'Six-box OTP verification with auto-advance, resend countdown, and a verified handoff screen. Keep input handling local until a provider is connected.',
  [
    file(
      'src/components/OtpInput.tsx',
      `import { useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function OtpInput({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const inputs = useRef<Array<TextInput | null>>([]);

  const update = (index: number, raw: string) => {
    const digit = raw.replace(/\\D/g, '').slice(-1);
    const next = [...value];
    next[index] = digit;
    onChange(next);

    if (digit && index < value.length - 1) {
      inputs.current[index + 1]?.focus();
    }
  };

  return (
    <View style={styles.row}>
      {value.map((digit, index) => (
        <TextInput
          key={index}
          ref={(node) => {
            inputs.current[index] = node;
          }}
          value={digit}
          onChangeText={(text) => update(index, text)}
          onKeyPress={(event) => {
            if (event.nativeEvent.key === 'Backspace' && !digit && index > 0) {
              inputs.current[index - 1]?.focus();
            }
          }}
          keyboardType="numeric"
          maxLength={1}
          style={[styles.box, digit && styles.boxFilled]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  box: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
  },
  boxFilled: { borderColor: APEX_THEME.accent, backgroundColor: 'rgba(155,123,255,0.16)' },
});
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { OtpInput } from '@/src/components/OtpInput';
import { APEX_THEME } from '@/src/theme';

export default function OtpScreen() {
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [seconds, setSeconds] = useState(28);
  const code = digits.join('');

  useEffect(() => {
    if (seconds <= 0) {
      return undefined;
    }

    const timer = setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [seconds]);

  return (
    <View style={styles.root}>
      <View style={styles.glow} pointerEvents="none" />
      <Text style={styles.eyebrow}>APEX · VERIFICATION</Text>
      <Text style={styles.title}>One more step</Text>
      <Text style={styles.copy}>We sent a code to alex@example.com. It expires soon, but this demo accepts any six digits.</Text>

      <View style={styles.inputWrap}>
        <OtpInput value={digits} onChange={setDigits} />
      </View>

      <TouchableOpacity
        style={[styles.button, code.length !== 6 && styles.disabled]}
        disabled={code.length !== 6}
        activeOpacity={0.9}
      >
        <Text style={styles.buttonLabel}>Verify code</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.resend} disabled={seconds > 0} onPress={() => setSeconds(28)}>
        <Text style={styles.resendLabel}>{seconds > 0 ? 'Resend in ' + seconds + 's' : 'Resend code'}</Text>
      </TouchableOpacity>

      <Link href="/verified" asChild>
        <TouchableOpacity style={styles.preview}>
          <Text style={styles.previewLabel}>Preview the verified screen</Text>
        </TouchableOpacity>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, padding: 24, paddingTop: 80 },
  glow: {
    position: 'absolute',
    top: -100,
    right: -100,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(103,232,249,0.16)',
  },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 11, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 34, fontWeight: '800', marginTop: 12 },
  copy: { color: APEX_THEME.muted, fontSize: 14, lineHeight: 21, marginTop: 12 },
  inputWrap: { marginTop: 32 },
  button: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 30, backgroundColor: APEX_THEME.accent },
  disabled: { opacity: 0.45 },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
  resend: { alignItems: 'center', marginTop: 16 },
  resendLabel: { color: APEX_THEME.accentSoft, fontSize: 13, fontWeight: '600' },
  preview: { alignItems: 'center', marginTop: 44 },
  previewLabel: { color: APEX_THEME.muted, fontSize: 12 },
});
`,
    ),
    file(
      'app/verified.tsx',
      `import { Link } from 'expo-router';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export default function VerifiedScreen() {
  return (
    <View style={styles.root}>
      <View style={styles.check}>
        <Text style={styles.checkMark}>✓</Text>
      </View>
      <Text style={styles.title}>You are verified</Text>
      <Text style={styles.copy}>Apex can now connect this handoff to your real dashboard or onboarding flow.</Text>
      <Link href="/" asChild>
        <TouchableOpacity style={styles.button}>
          <Text style={styles.buttonLabel}>Back to verification</Text>
        </TouchableOpacity>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, alignItems: 'center', justifyContent: 'center', padding: 28 },
  check: {
    width: 84,
    height: 84,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(74,222,128,0.16)',
    borderWidth: 1,
    borderColor: APEX_THEME.mint,
  },
  checkMark: { color: APEX_THEME.mint, fontSize: 38, fontWeight: '800' },
  title: { color: APEX_THEME.text, fontSize: 28, fontWeight: '800', marginTop: 24 },
  copy: { color: APEX_THEME.muted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 10 },
  button: { marginTop: 30, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 20, backgroundColor: APEX_THEME.accent },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
`,
    ),
    file(
      'README.md',
      `# Apex OTP Verify

A six-box Expo Go verification screen with auto-advance, backspace focus, resend countdown, and a verified handoff.

## What is inside
- \`src/components/OtpInput.tsx\` — reusable OTP boxes
- \`app/(tabs)/index.tsx\` — verification screen
- \`app/verified.tsx\` — success screen

## Pattern credits
- anday013/react-native-otp-entry — MIT — https://github.com/anday013/react-native-otp-entry
- yjose/input-otp-native — MIT — https://github.com/yjose/input-otp-native

Apex implemented the UI with React Native primitives, so it runs in Expo Go without a native OTP package.
`,
    ),
  ],
);

const dashboardFiles = baseFiles(
  'Apex Dashboard',
  'apex-dashboard',
  'Analytics dashboard with stat cards, a simple bar chart, activity feed, insights, and settings tabs. Keep charts dependency-free for Expo Go.',
  [
    file(
      'src/data/metrics.ts',
      `export const STATS = [
  { label: 'Active users', value: '12,480', delta: '+18.2%' },
  { label: 'Revenue', value: '$48.9k', delta: '+9.4%' },
  { label: 'Conversion', value: '7.8%', delta: '+1.6%' },
  { label: 'Retention', value: '64%', delta: '+3.1%' },
];

export const BARS = [
  { day: 'M', value: 46 },
  { day: 'T', value: 64 },
  { day: 'W', value: 52 },
  { day: 'T', value: 78 },
  { day: 'F', value: 61 },
  { day: 'S', value: 88 },
  { day: 'S', value: 72 },
];

export const ACTIVITY = [
  { title: 'New project created', detail: 'Lumio · 2 minutes ago', mark: '+' },
  { title: 'Template adapted', detail: 'Glass Launch · 18 minutes ago', mark: '✦' },
  { title: 'Expo Go preview opened', detail: 'Device · 1 hour ago', mark: '◇' },
  { title: 'Agent changes reviewed', detail: 'Codex · 3 hours ago', mark: '✓' },
];
`,
    ),
    file(
      'src/components/StatCard.tsx',
      `import { StyleSheet, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function StatCard({ label, value, delta }: { label: string; value: string; delta: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.delta}>{delta} this week</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 140,
    borderRadius: 18,
    padding: 16,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  label: { color: APEX_THEME.muted, fontSize: 11, fontWeight: '600' },
  value: { color: APEX_THEME.text, fontSize: 24, fontWeight: '800', marginTop: 8 },
  delta: { color: APEX_THEME.mint, fontSize: 11, fontWeight: '600', marginTop: 6 },
});
`,
    ),
    file(
      'app/(tabs)/_layout.tsx',
      `import { Tabs } from 'expo-router';

const APEX_TAB_ACCENT = '#9B7BFF';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: APEX_TAB_ACCENT,
        tabBarStyle: { backgroundColor: '#0b1020', borderTopColor: 'rgba(255,255,255,0.1)' },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Overview' }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { StyleSheet, ScrollView, Text, View } from 'react-native';
import { StatCard } from '@/src/components/StatCard';
import { ACTIVITY, BARS, STATS } from '@/src/data/metrics';
import { APEX_THEME } from '@/src/theme';

export default function DashboardScreen() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>APEX · OVERVIEW</Text>
      <Text style={styles.title}>Good morning, Alex</Text>
      <Text style={styles.copy}>Here is what is moving across your workspace today.</Text>

      <View style={styles.stats}>
        {STATS.map((stat) => (
          <StatCard key={stat.label} {...stat} />
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Weekly activity</Text>
          <Text style={styles.panelMeta}>+12% vs last week</Text>
        </View>
        <View style={styles.chart}>
          {BARS.map((bar, index) => (
            <View key={index} style={styles.barColumn}>
              <View style={[styles.bar, { height: bar.value }]} />
              <Text style={styles.barLabel}>{bar.day}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Recent activity</Text>
        <View style={styles.feed}>
          {ACTIVITY.map((item) => (
            <View key={item.title} style={styles.feedRow}>
              <View style={styles.feedMark}>
                <Text style={styles.feedGlyph}>{item.mark}</Text>
              </View>
              <View style={styles.feedCopy}>
                <Text style={styles.feedTitle}>{item.title}</Text>
                <Text style={styles.feedDetail}>{item.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  content: { padding: 20, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 30, fontWeight: '800', marginTop: 10 },
  copy: { color: APEX_THEME.muted, fontSize: 13, marginTop: 6, marginBottom: 24 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  panel: {
    marginTop: 18,
    borderRadius: 20,
    padding: 18,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  panelHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { color: APEX_THEME.text, fontSize: 15, fontWeight: '700' },
  panelMeta: { color: APEX_THEME.mint, fontSize: 11, fontWeight: '600' },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 130, marginTop: 18 },
  barColumn: { alignItems: 'center', justifyContent: 'flex-end', height: 130, gap: 8 },
  bar: { width: 22, borderRadius: 8, backgroundColor: APEX_THEME.accent },
  barLabel: { color: APEX_THEME.muted, fontSize: 10 },
  feed: { marginTop: 14, gap: 14 },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  feedMark: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.surfaceStrong,
  },
  feedGlyph: { color: APEX_THEME.accentSoft, fontSize: 15, fontWeight: '700' },
  feedCopy: { flex: 1 },
  feedTitle: { color: APEX_THEME.text, fontSize: 13, fontWeight: '700' },
  feedDetail: { color: APEX_THEME.muted, fontSize: 11, marginTop: 3 },
});
`,
    ),
    file(
      'app/(tabs)/insights.tsx',
      `import { StyleSheet, ScrollView, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

const INSIGHTS = [
  { title: 'Best day', value: 'Saturday', copy: '88% of your weekly activity.' },
  { title: 'Top source', value: 'Expo Go', copy: 'Most previews start on a phone.' },
  { title: 'Next move', value: 'Add billing', copy: 'Your users are ready for upgrades.' },
];

export default function InsightsScreen() {
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>APEX · INSIGHTS</Text>
      <Text style={styles.title}>Signals, not noise</Text>
      {INSIGHTS.map((item) => (
        <View key={item.title} style={styles.card}>
          <Text style={styles.label}>{item.title}</Text>
          <Text style={styles.value}>{item.value}</Text>
          <Text style={styles.copy}>{item.copy}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  content: { padding: 20, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 28, fontWeight: '800', marginTop: 10, marginBottom: 22 },
  card: {
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  label: { color: APEX_THEME.muted, fontSize: 11, fontWeight: '600' },
  value: { color: APEX_THEME.text, fontSize: 22, fontWeight: '800', marginTop: 8 },
  copy: { color: APEX_THEME.muted, fontSize: 12, marginTop: 6 },
});
`,
    ),
    file(
      'app/(tabs)/settings.tsx',
      `import { StyleSheet, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

const ROWS = ['Workspace', 'Notifications', 'Billing', 'Connected agents'];

export default function SettingsScreen() {
  return (
    <View style={styles.root}>
      <Text style={styles.eyebrow}>APEX · SETTINGS</Text>
      <Text style={styles.title}>Workspace controls</Text>
      <View style={styles.card}>
        {ROWS.map((row) => (
          <View key={row} style={styles.row}>
            <Text style={styles.rowLabel}>{row}</Text>
            <Text style={styles.chevron}>›</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, padding: 20, paddingTop: 64 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 28, fontWeight: '800', marginTop: 10, marginBottom: 22 },
  card: { borderRadius: 18, backgroundColor: APEX_THEME.surface, borderWidth: 1, borderColor: APEX_THEME.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 16 },
  rowLabel: { color: APEX_THEME.text, fontSize: 14, fontWeight: '600' },
  chevron: { color: APEX_THEME.muted, fontSize: 20 },
});
`,
    ),
    file(
      'README.md',
      `# Apex Dashboard

A dependency-free Expo Go analytics dashboard with overview, insights, and settings tabs.

## What is inside
- \`app/(tabs)/index.tsx\` — stats, bar chart, activity feed
- \`app/(tabs)/insights.tsx\` and \`app/(tabs)/settings.tsx\`
- \`src/data/metrics.ts\` — swap this for a real API
- \`src/components/StatCard.tsx\`

## Pattern credits
- bhavyajshah/stock-market-app-ui-template — MIT — https://github.com/bhavyajshah/stock-market-app-ui-template

Apex kept the generic information architecture and rebuilt it with React Native primitives.
`,
    ),
  ],
);

const chatFiles = baseFiles(
  'Apex Chatbot',
  'apex-chatbot',
  'Chatbot UI with bubbles, streaming-style replies, typing indicator, and a composer. Keep the mock reply local until the user connects an AI provider.',
  [
    file(
      'src/data/chat.ts',
      `export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export const INITIAL_MESSAGES: ChatMessage[] = [
  { id: 'm1', role: 'assistant', text: 'Hi! I am your Apex copilot. What should we build today?' },
  { id: 'm2', role: 'user', text: 'Give me a starter for a habit tracker.' },
  { id: 'm3', role: 'assistant', text: 'Done. I would start with a today list, a streak ring, and a weekly heatmap.' },
];

export function mockReply(prompt: string): string {
  if (/habit|streak/i.test(prompt)) {
    return 'Try three screens: Today, Progress, and Insights. Apex can generate the Expo Router files next.';
  }

  if (/dash|analytics/i.test(prompt)) {
    return 'A clean dashboard needs one hero metric, four supporting stats, and an activity feed. I can scaffold that.';
  }

  return 'Got it. Ask Apex to turn this into real screens, then open the result in Expo Go.';
}
`,
    ),
    file(
      'src/components/ChatBubble.tsx',
      `import { StyleSheet, Text, View } from 'react-native';
import type { ChatMessage } from '@/src/data/chat';
import { APEX_THEME } from '@/src/theme';

export function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';

  return (
    <View style={[styles.row, isUser && styles.rowUser]}>
      <View style={[styles.bubble, isUser && styles.bubbleUser]}>
        <Text style={[styles.text, isUser && styles.textUser]}>{message.text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginVertical: 5, alignItems: 'flex-start' },
  rowUser: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '84%',
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: APEX_THEME.surfaceStrong,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  bubbleUser: {
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 6,
    backgroundColor: APEX_THEME.accent,
    borderColor: APEX_THEME.accent,
  },
  text: { color: APEX_THEME.text, fontSize: 14, lineHeight: 20 },
  textUser: { color: '#fff' },
});
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ChatBubble } from '@/src/components/ChatBubble';
import { INITIAL_MESSAGES, mockReply, type ChatMessage } from '@/src/data/chat';
import { APEX_THEME } from '@/src/theme';

export default function ChatScreen() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages, typing]);

  const send = () => {
    const text = draft.trim();

    if (!text) {
      return;
    }

    const userMessage: ChatMessage = { id: 'u-' + Date.now(), role: 'user', text };
    setMessages((current) => [...current, userMessage]);
    setDraft('');
    setTyping(true);

    setTimeout(() => {
      setMessages((current) => [
        ...current,
        { id: 'a-' + Date.now(), role: 'assistant', text: mockReply(text) },
      ]);
      setTyping(false);
    }, 700);
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={16}>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>A</Text>
        </View>
        <View>
          <Text style={styles.title}>Apex Copilot</Text>
          <Text style={styles.status}>Online · demo replies</Text>
        </View>
      </View>

      <ScrollView ref={scrollRef} style={styles.messages} contentContainerStyle={styles.messagesContent}>
        {messages.map((message) => (
          <ChatBubble key={message.id} message={message} />
        ))}
        {typing && (
          <View style={styles.typing}>
            <Text style={styles.typingText}>Apex is thinking</Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.composer}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={send}
          placeholder="Ask Apex to build something…"
          placeholderTextColor={APEX_THEME.muted}
          style={styles.input}
        />
        <TouchableOpacity style={styles.send} onPress={send} activeOpacity={0.9}>
          <Text style={styles.sendLabel}>↑</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 64, paddingBottom: 14 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.accent,
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 18 },
  title: { color: APEX_THEME.text, fontSize: 15, fontWeight: '700' },
  status: { color: APEX_THEME.muted, fontSize: 11, marginTop: 2 },
  messages: { flex: 1 },
  messagesContent: { paddingHorizontal: 16, paddingVertical: 12 },
  typing: { alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: APEX_THEME.surface },
  typingText: { color: APEX_THEME.muted, fontSize: 12 },
  composer: { flexDirection: 'row', gap: 8, padding: 14, paddingBottom: 24 },
  input: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  send: {
    width: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.accent,
  },
  sendLabel: { color: '#fff', fontSize: 20, fontWeight: '700' },
});
`,
    ),
    file(
      'README.md',
      `# Apex Chatbot

A polished Expo Go chat UI with mock streaming-style replies.

## What is inside
- \`app/(tabs)/index.tsx\` — chat screen and composer
- \`src/components/ChatBubble.tsx\`
- \`src/data/chat.ts\` — swap \`mockReply\` for a real provider

## Pattern credits
- kesha-antonov/react-native-chat — MIT — https://github.com/kesha-antonov/react-native-chat

Apex rebuilt the pattern with Expo Go-safe primitives. No proprietary chat SDK is included.
`,
    ),
  ],
);

const fullStackFiles = baseFiles(
  'Apex Full Stack',
  'apex-fullstack',
  'Full-stack Expo starter with a typed API client, local mock fallback, a dependency-free Node server, and a project detail route. Adapt the API layer to a real backend when requested.',
  [
    file(
      'src/data/mock.ts',
      `export interface Project {
  id: string;
  name: string;
  status: 'Planning' | 'Building' | 'Live';
  progress: number;
  owner: string;
}

export const MOCK_PROJECTS: Project[] = [
  { id: 'lumio', name: 'Lumio habit tracker', status: 'Live', progress: 100, owner: 'Alex' },
  { id: 'ledgerly', name: 'Ledgerly expenses', status: 'Building', progress: 68, owner: 'Sam' },
  { id: 'orbit', name: 'Orbit dashboards', status: 'Planning', progress: 24, owner: 'Riley' },
];
`,
    ),
    file(
      'src/lib/api.ts',
      `import { MOCK_PROJECTS, type Project } from '@/src/data/mock';

const apiUrl = process.env.EXPO_PUBLIC_API_URL;

export async function listProjects(): Promise<Project[]> {
  if (!apiUrl) {
    return MOCK_PROJECTS;
  }

  try {
    const response = await fetch(apiUrl.replace(/\\/$/, '') + '/projects');

    if (!response.ok) {
      throw new Error('Request failed');
    }

    return (await response.json()) as Project[];
  } catch {
    return MOCK_PROJECTS;
  }
}

export async function createProject(name: string): Promise<Project> {
  if (!apiUrl) {
    return {
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'new-project',
      name,
      status: 'Planning',
      progress: 8,
      owner: 'You',
    };
  }

  const response = await fetch(apiUrl.replace(/\\/$/, '') + '/projects', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

  if (!response.ok) {
    throw new Error('The API rejected the project.');
  }

  return (await response.json()) as Project;
}
`,
    ),
    file(
      'server/index.mjs',
      `import { createServer } from 'node:http';

const port = Number(process.env.PORT || 4000);

const projects = [
  { id: 'lumio', name: 'Lumio habit tracker', status: 'Live', progress: 100, owner: 'Alex' },
  { id: 'ledgerly', name: 'Ledgerly expenses', status: 'Building', progress: 68, owner: 'Sam' },
  { id: 'orbit', name: 'Orbit dashboards', status: 'Planning', progress: 24, owner: 'Riley' },
];

function send(response, status, payload) {
  response.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
  });
  response.end(JSON.stringify(payload));
}

const server = createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    send(response, 204, {});
    return;
  }

  if (request.url === '/health' && request.method === 'GET') {
    send(response, 200, { ok: true, service: 'apex-fullstack' });
    return;
  }

  if (request.url === '/projects' && request.method === 'GET') {
    send(response, 200, projects);
    return;
  }

  if (request.url === '/projects' && request.method === 'POST') {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const name = String(parsed.name || 'Untitled project');
        const project = {
          id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'new-project',
          name,
          status: 'Planning',
          progress: 8,
          owner: 'You',
        };
        projects.push(project);
        send(response, 201, project);
      } catch {
        send(response, 400, { error: 'Invalid JSON body.' });
      }
    });
    return;
  }

  send(response, 404, { error: 'Not found.' });
});

server.listen(port, () => {
  console.log('Apex full-stack API listening on http://localhost:' + port);
});
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { Project } from '@/src/data/mock';
import { createProject, listProjects } from '@/src/lib/api';
import { APEX_THEME } from '@/src/theme';

export default function FullStackHome() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    setProjects(await listProjects());
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const add = async () => {
    const value = name.trim();

    if (!value) {
      return;
    }

    const project = await createProject(value);
    setProjects((current) => [project, ...current]);
    setName('');
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={APEX_THEME.accentSoft} />}>
      <Text style={styles.eyebrow}>APEX · FULL STACK</Text>
      <Text style={styles.title}>Projects</Text>
      <Text style={styles.copy}>The app uses EXPO_PUBLIC_API_URL when set and falls back to local mock data in Expo Go.</Text>

      <View style={styles.form}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="New project name"
          placeholderTextColor={APEX_THEME.muted}
          style={styles.input}
        />
        <TouchableOpacity style={styles.add} onPress={() => void add()}>
          <Text style={styles.addLabel}>Add</Text>
        </TouchableOpacity>
      </View>

      {projects.map((project) => (
        <Link key={project.id} href={'/project/' + project.id} asChild>
          <TouchableOpacity style={styles.card} activeOpacity={0.9}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{project.name}</Text>
              <Text style={[styles.status, project.status === 'Live' && styles.statusLive]}>{project.status}</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: project.progress + '%' }]} />
            </View>
            <Text style={styles.cardMeta}>{project.progress}% · owned by {project.owner}</Text>
          </TouchableOpacity>
        </Link>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  content: { padding: 20, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 30, fontWeight: '800', marginTop: 10 },
  copy: { color: APEX_THEME.muted, fontSize: 13, lineHeight: 19, marginTop: 8, marginBottom: 22 },
  form: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  input: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  add: { borderRadius: 14, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: APEX_THEME.accent },
  addLabel: { color: '#fff', fontWeight: '700', fontSize: 13 },
  card: {
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    backgroundColor: APEX_THEME.surface,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: APEX_THEME.text, fontSize: 15, fontWeight: '700', flex: 1 },
  status: { color: APEX_THEME.accentSoft, fontSize: 10, fontWeight: '700' },
  statusLive: { color: APEX_THEME.mint },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: APEX_THEME.surfaceStrong, marginTop: 16 },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: APEX_THEME.accent },
  cardMeta: { color: APEX_THEME.muted, fontSize: 11, marginTop: 10 },
});
`,
    ),
    file(
      'app/project/[id].tsx',
      `import { Link, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Project } from '@/src/data/mock';
import { listProjects } from '@/src/lib/api';
import { APEX_THEME } from '@/src/theme';

export default function ProjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);

  useEffect(() => {
    void listProjects().then((items) => setProject(items.find((item) => item.id === id) ?? null));
  }, [id]);

  return (
    <View style={styles.root}>
      <Text style={styles.eyebrow}>APEX · PROJECT</Text>
      <Text style={styles.title}>{project ? project.name : 'Loading…'}</Text>
      <Text style={styles.copy}>
        {project ? project.status + ' · ' + project.progress + '% complete' : 'Fetching the latest project state.'}
      </Text>
      <Link href="/" asChild>
        <TouchableOpacity style={styles.button}>
          <Text style={styles.buttonLabel}>Back to projects</Text>
        </TouchableOpacity>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, padding: 24, paddingTop: 72 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 28, fontWeight: '800', marginTop: 12 },
  copy: { color: APEX_THEME.muted, fontSize: 14, marginTop: 10 },
  button: { marginTop: 30, borderRadius: 14, paddingVertical: 14, alignItems: 'center', backgroundColor: APEX_THEME.accent },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
`,
    ),
    file(
      'README.md',
      `# Apex Full Stack

An Expo Go app plus a tiny dependency-free API server. The client falls back to local mock data so it always runs on a phone.

## Run it
- Phone: \`npm start\`, then scan the Apex Expo Go QR.
- API: \`npm run server\` on the host, then set \`EXPO_PUBLIC_API_URL=http://<host-ip>:4000\`.

## What is inside
- \`src/lib/api.ts\` — typed client with mock fallback
- \`server/index.mjs\` — health/list/create endpoints
- \`app/project/[id].tsx\` — detail route

## Pattern credits
- t3-oss/create-t3-turbo — MIT — https://github.com/t3-oss/create-t3-turbo
- obytes/react-native-template-obytes — MIT — https://github.com/obytes/react-native-template-obytes
- infinitered/ignite — MIT (brand assets excluded) — https://github.com/infinitered/ignite

Apex adapted architecture patterns only. No hosted auth, database control plane, provisioning, or WebContainer code is included.
`,
    ),
  ],
  { serverScript: true },
);

const onboardingFiles = baseFiles(
  'Apex Onboarding',
  'apex-onboarding',
  'Four-step onboarding carousel with progress, skip, and a finish handoff. Keep it Expo Go safe and easy for an agent to rebrand.',
  [
    file(
      'src/data/onboarding.ts',
      `export const ONBOARDING_STEPS = [
  { mark: '✦', kicker: 'Capture', title: 'Catch the idea', copy: 'Drop a prompt, a sketch, or a half-formed thought. Apex keeps it moving.' },
  { mark: '◇', kicker: 'Shape', title: 'See the first version', copy: 'Apex builds a working screen before you have to configure anything.' },
  { mark: '◈', kicker: 'Connect', title: 'Make it talk', copy: 'Link micro-apps, add a backend, or bring in your own coding agent.' },
  { mark: '✓', kicker: 'Ship', title: 'Open it on your phone', copy: 'Scan the Expo Go QR and share something real in minutes.' },
];
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ONBOARDING_STEPS } from '@/src/data/onboarding';
import { APEX_THEME } from '@/src/theme';

export default function OnboardingFlow() {
  const [step, setStep] = useState(0);
  const item = ONBOARDING_STEPS[step];
  const last = step === ONBOARDING_STEPS.length - 1;

  return (
    <View style={styles.root}>
      <View style={styles.glow} pointerEvents="none" />
      <View style={styles.top}>
        <Text style={styles.brand}>APEX · WHERE IDEAS BEGIN</Text>
        <TouchableOpacity onPress={() => setStep(ONBOARDING_STEPS.length - 1)}>
          <Text style={styles.skip}>Skip</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.center}>
        <Text style={styles.mark}>{item.mark}</Text>
        <Text style={styles.kicker}>{item.kicker}</Text>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.copy}>{item.copy}</Text>
      </View>

      <View style={styles.progress}>
        {ONBOARDING_STEPS.map((entry, index) => (
          <View key={entry.title} style={[styles.segment, index <= step && styles.segmentActive]} />
        ))}
      </View>

      <TouchableOpacity style={styles.button} onPress={() => setStep(last ? 0 : step + 1)} activeOpacity={0.9}>
        <Text style={styles.buttonLabel}>{last ? 'Start building' : 'Next'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg, padding: 24, paddingTop: 64, paddingBottom: 48 },
  glow: {
    position: 'absolute',
    bottom: -140,
    right: -120,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: 'rgba(155,123,255,0.2)',
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: APEX_THEME.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.6 },
  skip: { color: APEX_THEME.accentSoft, fontSize: 13, fontWeight: '600' },
  center: { flex: 1, justifyContent: 'center' },
  mark: { color: APEX_THEME.accentSoft, fontSize: 52, marginBottom: 24 },
  kicker: { color: APEX_THEME.cyan, fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  title: { color: APEX_THEME.text, fontSize: 34, fontWeight: '800', marginTop: 12 },
  copy: { color: APEX_THEME.muted, fontSize: 15, lineHeight: 23, marginTop: 14 },
  progress: { flexDirection: 'row', gap: 6, marginBottom: 22 },
  segment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: APEX_THEME.surfaceStrong },
  segmentActive: { backgroundColor: APEX_THEME.accent },
  button: { borderRadius: 16, paddingVertical: 16, alignItems: 'center', backgroundColor: APEX_THEME.accent },
  buttonLabel: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
`,
    ),
    file(
      'README.md',
      `# Apex Onboarding

A four-step Expo Go onboarding flow with progress segments and a finish handoff.

## What is inside
- \`app/(tabs)/index.tsx\` — the carousel
- \`src/data/onboarding.ts\` — editable copy
- \`src/theme.ts\` — shared palette

## Pattern credits
- Solarin-Johnson/react-native-onboarding — MIT — https://github.com/Solarin-Johnson/react-native-onboarding
- expo/examples — MIT — https://github.com/expo/examples

Apex rebuilt the flow with managed Expo components so it runs in Expo Go.
`,
    ),
  ],
);

const uiKitFiles = baseFiles(
  'Apex UI Kit',
  'apex-ui-kit',
  'Reusable Expo Go primitives — buttons, cards, avatars, badges, text fields, and toggles — with a live component showcase. Keep primitives dependency-free and easy to restyle.',
  [
    file(
      'src/components/ui/Button.tsx',
      `import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function Button({ label, onPress, variant = 'primary', disabled = false }: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.88}
      style={[
        styles.button,
        variant === 'secondary' && styles.secondary,
        variant === 'ghost' && styles.ghost,
        disabled && styles.disabled,
      ]}>
      <Text style={[styles.label, variant !== 'primary' && styles.secondaryLabel]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 14, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', backgroundColor: APEX_THEME.accent },
  secondary: { backgroundColor: APEX_THEME.surfaceStrong, borderWidth: 1, borderColor: APEX_THEME.border },
  ghost: { backgroundColor: 'transparent', borderWidth: 0 },
  disabled: { opacity: 0.45 },
  label: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryLabel: { color: APEX_THEME.text },
});
`,
    ),
    file(
      'src/components/ui/Card.tsx',
      `import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function Card({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return <View style={[styles.card, accent && styles.accent]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, padding: 18, backgroundColor: APEX_THEME.surface, borderWidth: 1, borderColor: APEX_THEME.border },
  accent: { backgroundColor: 'rgba(155,123,255,0.14)', borderColor: 'rgba(155,123,255,0.4)' },
});
`,
    ),
    file(
      'src/components/ui/Avatar.tsx',
      `import { StyleSheet, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function Avatar({ initials, online = false }: { initials: string; online?: boolean }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.avatar}>
        <Text style={styles.label}>{initials}</Text>
      </View>
      {online ? <View style={styles.online} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 48, height: 48 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: APEX_THEME.surfaceStrong,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
  },
  label: { color: APEX_THEME.accentSoft, fontWeight: '800', fontSize: 15 },
  online: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: APEX_THEME.mint,
    borderWidth: 2,
    borderColor: APEX_THEME.bg,
  },
});
`,
    ),
    file(
      'src/components/ui/Badge.tsx',
      `import { StyleSheet, Text, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'accent' }) {
  return (
    <View style={[styles.badge, tone === 'success' && styles.success, tone === 'accent' && styles.accent]}>
      <Text style={[styles.label, tone === 'success' && styles.successLabel, tone === 'accent' && styles.accentLabel]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: APEX_THEME.surfaceStrong },
  success: { backgroundColor: 'rgba(74,222,128,0.14)' },
  accent: { backgroundColor: 'rgba(155,123,255,0.18)' },
  label: { color: APEX_THEME.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  successLabel: { color: APEX_THEME.mint },
  accentLabel: { color: APEX_THEME.accentSoft },
});
`,
    ),
    file(
      'src/components/ui/TextField.tsx',
      `import { StyleSheet, Text, TextInput, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function TextField({ label, value, onChangeText, placeholder }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={APEX_THEME.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { color: APEX_THEME.text, fontSize: 12, fontWeight: '700' },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APEX_THEME.border,
    backgroundColor: APEX_THEME.surface,
    color: APEX_THEME.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
});
`,
    ),
    file(
      'src/components/ui/Toggle.tsx',
      `import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { APEX_THEME } from '@/src/theme';

export function Toggle({ value, onChange }: { value: boolean; onChange: (next: boolean) => void }) {
  return (
    <TouchableOpacity onPress={() => onChange(!value)} style={[styles.track, value && styles.trackOn]}>
      <View style={[styles.thumb, value && styles.thumbOn]} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  track: { width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: APEX_THEME.surfaceStrong },
  trackOn: { backgroundColor: APEX_THEME.accent },
  thumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: APEX_THEME.text },
  thumbOn: { transform: [{ translateX: 20 }] },
});
`,
    ),
    file(
      'app/(tabs)/index.tsx',
      `import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/src/components/ui/Avatar';
import { Badge } from '@/src/components/ui/Badge';
import { Button } from '@/src/components/ui/Button';
import { Card } from '@/src/components/ui/Card';
import { TextField } from '@/src/components/ui/TextField';
import { Toggle } from '@/src/components/ui/Toggle';
import { APEX_THEME } from '@/src/theme';

export default function UiKitShowcase() {
  const [name, setName] = useState('');
  const [notifications, setNotifications] = useState(true);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>APEX · UI KIT</Text>
      <Text style={styles.title}>Primitives that feel at home</Text>
      <Text style={styles.copy}>A small, editable design system built only from React Native primitives. Ask Apex to rebrand it.</Text>

      <Card accent>
        <Text style={styles.section}>Buttons</Text>
        <View style={styles.row}>
          <Button label="Primary" />
          <Button label="Secondary" variant="secondary" />
          <Button label="Ghost" variant="ghost" />
        </View>
      </Card>

      <Card>
        <Text style={styles.section}>Identity</Text>
        <View style={styles.row}>
          <Avatar initials="AP" online />
          <Badge label="EXPO GO" tone="accent" />
          <Badge label="LIVE" tone="success" />
          <Badge label="LOCAL" />
        </View>
      </Card>

      <Card>
        <Text style={styles.section}>Inputs</Text>
        <TextField label="Display name" value={name} onChangeText={setName} placeholder="Alex" />
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Notifications</Text>
          <Toggle value={notifications} onChange={setNotifications} />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: APEX_THEME.bg },
  content: { padding: 20, paddingTop: 64, paddingBottom: 40 },
  eyebrow: { color: APEX_THEME.cyan, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 },
  title: { color: APEX_THEME.text, fontSize: 30, fontWeight: '800', marginTop: 10 },
  copy: { color: APEX_THEME.muted, fontSize: 13, lineHeight: 19, marginTop: 8, marginBottom: 24 },
  section: { color: APEX_THEME.text, fontSize: 13, fontWeight: '700', marginBottom: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  toggleLabel: { color: APEX_THEME.text, fontSize: 13, fontWeight: '600' },
});
`,
    ),
    file(
      'README.md',
      `# Apex UI Kit

A dependency-free Expo Go component kit with a live showcase screen.

## What is inside
- \`src/components/ui/\` — Button, Card, Avatar, Badge, TextField, Toggle
- \`app/(tabs)/index.tsx\` — component showcase
- \`src/theme.ts\` — single palette to rebrand the whole kit

## Pattern credits
- gluestack/gluestack-ui — MIT — https://github.com/gluestack/gluestack-ui
- founded-labs/react-native-reusables — MIT — https://github.com/founded-labs/react-native-reusables

Apex rewrote each primitive with managed React Native components so the kit runs in Expo Go.
`,
    ),
  ],
);

export const APEX_EXPO_MARKETPLACE_STARTERS: Template[] = [
  {
    name: 'Apex Glass Launch',
    label: 'Glassmorphism Launch',
    description: 'A premium Expo Go launch screen with glass cards, depth glows, and onboarding.',
    githubRepo: 'local:apex-market-glass-launch',
    tags: ['expo', 'mobile', 'glassmorphism', 'onboarding', 'design'],
    icon: 'i-ph:sparkles',
  },
  {
    name: 'Apex Onboarding',
    label: 'Onboarding Flow',
    description: 'A four-step Expo Go onboarding carousel ready for Apex to rebrand.',
    githubRepo: 'local:apex-market-onboarding',
    tags: ['expo', 'mobile', 'onboarding', 'design'],
    icon: 'i-ph:slideshow',
  },
  {
    name: 'Apex Login',
    label: 'Premium Login',
    description: 'Expo Go login, signup, and OTP screens with a reusable glass auth shell.',
    githubRepo: 'local:apex-market-login',
    tags: ['expo', 'mobile', 'auth', 'login', 'signup'],
    icon: 'i-ph:lock-key',
  },
  {
    name: 'Apex OTP Verify',
    label: 'OTP Verification',
    description: 'Six-box verification with auto-advance, resend countdown, and success handoff.',
    githubRepo: 'local:apex-market-otp',
    tags: ['expo', 'mobile', 'auth', 'otp', 'verification'],
    icon: 'i-ph:shield-check',
  },
  {
    name: 'Apex Dashboard',
    label: 'Analytics Dashboard',
    description: 'Expo Go dashboard with stats, a bar chart, activity feed, and extra tabs.',
    githubRepo: 'local:apex-market-dashboard',
    tags: ['expo', 'mobile', 'dashboard', 'analytics', 'admin'],
    icon: 'i-ph:chart-line',
  },
  {
    name: 'Apex Chatbot',
    label: 'Chatbot UI',
    description: 'Chat bubbles, typing indicator, and composer with local mock replies.',
    githubRepo: 'local:apex-market-chatbot',
    tags: ['expo', 'mobile', 'chatbot', 'chat', 'ai'],
    icon: 'i-ph:chat-circle-text',
  },
  {
    name: 'Apex UI Kit',
    label: 'UI Kit Primitives',
    description: 'Editable buttons, cards, avatars, badges, inputs, and toggles with a live showcase.',
    githubRepo: 'local:apex-market-ui-kit',
    tags: ['expo', 'mobile', 'ui', 'components', 'design-system'],
    icon: 'i-ph:components',
  },
  {
    name: 'Apex Full Stack',
    label: 'Full Stack Starter',
    description: 'Expo app, typed API client, mock fallback, and a dependency-free Node server.',
    githubRepo: 'local:apex-market-fullstack',
    tags: ['expo', 'mobile', 'fullstack', 'api', 'server'],
    icon: 'i-ph:stack',
  },
];

/** Keyed exactly like existing local starters, so the existing import route works unchanged. */
export const APEX_EXPO_MARKETPLACE_TEMPLATES: Record<string, ApexTemplateFile[]> = {
  'local:apex-market-glass-launch': glassFiles,
  'local:apex-market-onboarding': onboardingFiles,
  'local:apex-market-login': loginFiles,
  'local:apex-market-otp': otpFiles,
  'local:apex-market-dashboard': dashboardFiles,
  'local:apex-market-chatbot': chatFiles,
  'local:apex-market-ui-kit': uiKitFiles,
  'local:apex-market-fullstack': fullStackFiles,
};

/** Curated marketplace metadata. All entries are local, review-first Expo Go scaffolds. */
export type ApexExpoTemplateCategory = 'Basics' | 'Design' | 'Auth' | 'Product' | 'AI' | 'Full stack';

export interface ApexExpoMarketplaceEntry {
  id: string;
  starterName: string;
  label: string;
  description: string;
  category: ApexExpoTemplateCategory;
  tags: string[];
  icon: string;
  highlights: string[];
  sourceName: string;
  sourceUrl: string;
  license: string;
  bundled: true;
}

export const APEX_EXPO_MARKETPLACE_CATEGORIES: ApexExpoTemplateCategory[] = [
  'Basics',
  'Design',
  'Auth',
  'Product',
  'AI',
  'Full stack',
];

export const APEX_EXPO_MARKETPLACE: ApexExpoMarketplaceEntry[] = [
  {
    id: 'local:apex-expo-sdk-58',
    starterName: 'Expo App',
    label: 'Expo Go Base',
    description: 'A clean Expo SDK 58 + Expo Router foundation. The blank canvas Apex adapts into any mobile idea.',
    category: 'Basics',
    tags: ['expo', 'router', 'typescript', 'blank', 'mobile'],
    icon: 'i-bolt:expo',
    highlights: ['Expo SDK 58', 'Expo Router 58', 'Tabs and typed routes'],
    sourceName: 'Apex · Spyro Companies',
    sourceUrl: 'https://github.com/expo/examples',
    license: 'Apex-owned scaffold · MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-glass-launch',
    starterName: 'Apex Glass Launch',
    label: 'Glassmorphism Launch',
    description: 'A premium launch surface with translucent cards, depth glows, and a three-step onboarding handoff.',
    category: 'Design',
    tags: ['glassmorphism', 'launch', 'onboarding', 'design', 'splash'],
    icon: 'i-ph:sparkles',
    highlights: ['Glass cards', 'Onboarding carousel', 'Shared theme'],
    sourceName: 'expo/examples · lemuayala/glass-ui',
    sourceUrl: 'https://github.com/lemuayala/glass-ui',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-onboarding',
    starterName: 'Apex Onboarding',
    label: 'Onboarding Flow',
    description: 'Four polished onboarding steps with progress, skip, and a finish handoff that Apex can rebrand.',
    category: 'Design',
    tags: ['onboarding', 'walkthrough', 'startup', 'design', 'mobile'],
    icon: 'i-ph:slideshow',
    highlights: ['Four steps', 'Progress segments', 'Editable copy'],
    sourceName: 'Solarin-Johnson/react-native-onboarding',
    sourceUrl: 'https://github.com/Solarin-Johnson/react-native-onboarding',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-login',
    starterName: 'Apex Login',
    label: 'Premium Login',
    description: 'Login, signup, and OTP screens with validation, password visibility, and reusable auth styling.',
    category: 'Auth',
    tags: ['login', 'auth', 'signup', 'password', 'mobile'],
    icon: 'i-ph:lock-key',
    highlights: ['Login + signup', 'Inline validation', 'OTP handoff'],
    sourceName: 'gluestack/gluestack-ui',
    sourceUrl: 'https://github.com/gluestack/gluestack-ui',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-otp',
    starterName: 'Apex OTP Verify',
    label: 'OTP Verification',
    description: 'Six-box verification with auto-advance, backspace focus, resend countdown, and a success screen.',
    category: 'Auth',
    tags: ['otp', 'verification', 'auth', 'code', 'security'],
    icon: 'i-ph:shield-check',
    highlights: ['Auto-advance boxes', 'Resend timer', 'Success screen'],
    sourceName: 'anday013/react-native-otp-entry · yjose/input-otp-native',
    sourceUrl: 'https://github.com/anday013/react-native-otp-entry',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-dashboard',
    starterName: 'Apex Dashboard',
    label: 'Analytics Dashboard',
    description:
      'A mobile analytics dashboard with stat cards, a dependency-free chart, activity feed, and extra tabs.',
    category: 'Product',
    tags: ['dashboard', 'analytics', 'admin', 'charts', 'stats'],
    icon: 'i-ph:chart-line',
    highlights: ['Stat cards', 'Bar chart', 'Activity feed'],
    sourceName: 'bhavyajshah/stock-market-app-ui-template',
    sourceUrl: 'https://github.com/bhavyajshah/stock-market-app-ui-template',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-ui-kit',
    starterName: 'Apex UI Kit',
    label: 'UI Kit Primitives',
    description:
      'Button, card, avatar, badge, input, and toggle primitives with a live showcase and one shared palette.',
    category: 'Design',
    tags: ['ui', 'components', 'design-system', 'primitives', 'theme'],
    icon: 'i-ph:components',
    highlights: ['Six primitives', 'Live showcase', 'One palette'],
    sourceName: 'gluestack/gluestack-ui · founded-labs/react-native-reusables',
    sourceUrl: 'https://github.com/founded-labs/react-native-reusables',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-chatbot',
    starterName: 'Apex Chatbot',
    label: 'Chatbot UI',
    description:
      'Chat bubbles, typing indicator, and composer with local mock replies, ready to connect to a provider.',
    category: 'AI',
    tags: ['chatbot', 'chat', 'ai', 'messaging', 'copilot'],
    icon: 'i-ph:chat-circle-text',
    highlights: ['Chat bubbles', 'Typing state', 'Mock replies'],
    sourceName: 'kesha-antonov/react-native-chat',
    sourceUrl: 'https://github.com/kesha-antonov/react-native-chat',
    license: 'MIT patterns',
    bundled: true,
  },
  {
    id: 'local:apex-market-fullstack',
    starterName: 'Apex Full Stack',
    label: 'Full Stack Starter',
    description: 'Expo Go app, typed API client with mock fallback, and a dependency-free Node API server.',
    category: 'Full stack',
    tags: ['fullstack', 'api', 'server', 'backend', 'projects'],
    icon: 'i-ph:stack',
    highlights: ['Typed API client', 'Mock fallback', 'Node API server'],
    sourceName: 't3-oss/create-t3-turbo · obytes/react-native-template-obytes · infinitered/ignite',
    sourceUrl: 'https://github.com/t3-oss/create-t3-turbo',
    license: 'MIT patterns',
    bundled: true,
  },
];

export function getApexExpoMarketplaceHref(entry: ApexExpoMarketplaceEntry): string {
  return `/starter?template=${encodeURIComponent(entry.starterName)}`;
}

export function filterApexExpoMarketplace(
  query: string,
  category: ApexExpoTemplateCategory | 'All',
): ApexExpoMarketplaceEntry[] {
  const term = query.trim().toLowerCase();

  return APEX_EXPO_MARKETPLACE.filter((entry) => {
    if (category !== 'All' && entry.category !== category) {
      return false;
    }

    if (!term) {
      return true;
    }

    return [
      entry.label,
      entry.description,
      entry.category,
      entry.sourceName,
      entry.license,
      ...entry.tags,
      ...entry.highlights,
    ]
      .join(' ')
      .toLowerCase()
      .includes(term);
  });
}
