/*
 * Apex-owned Expo starter.
 *
 * The old workbench fetched `blueberry-llm/bolt-expo-template` at generation
 * time, which still pinned Expo SDK 53 / Router 5. Apex ships a current,
 * text-only Expo SDK 58 + Expo Router 58 starter locally instead, so generated
 * apps are reproducible and do not depend on a stale third-party repository.
 */
export interface ApexTemplateFile {
  name: string;
  path: string;
  content: string;
}

export const APEX_EXPO_SDK = '58.0.26';
export const APEX_EXPO_ROUTER = '58.0.32';

export const APEX_EXPO_TEMPLATE_FILES: ApexTemplateFile[] = [
  {
    name: 'package.json',
    path: 'package.json',
    content: `{
  "name": "apex-expo-app",
  "version": "1.0.0",
  "private": true,
  "main": "expo-router/entry",
  "scripts": {
    "start": "CI=0 expo start",
    "android": "expo start --android",
    "ios": "expo start --ios",
    "web": "expo start --web",
    "lint": "expo lint"
  },
  "dependencies": {
    "expo": "~${APEX_EXPO_SDK}",
    "expo-constants": "~58.0.16",
    "expo-font": "~58.0.12",
    "expo-linking": "~58.0.17",
    "expo-router": "~${APEX_EXPO_ROUTER}",
    "expo-splash-screen": "~58.0.14",
    "expo-status-bar": "~58.0.5",
    "expo-web-browser": "~58.1.0",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "react-native": "0.88.1",
    "react-native-safe-area-context": "~5.11.1",
    "react-native-screens": "~4.30.1",
    "react-native-web": "~0.21.4"
  },
  "devDependencies": {
    "@types/react": "~19.3.0",
    "typescript": "~6.0.3"
  }
}
`,
  },
  {
    name: 'app.json',
    path: 'app.json',
    content: `{
  "expo": {
    "name": "Apex App",
    "slug": "apex-expo-app",
    "version": "1.0.0",
    "orientation": "portrait",
    "scheme": "apexapp",
    "userInterfaceStyle": "automatic",
    "web": {
      "bundler": "metro"
    },
    "plugins": ["expo-router"],
    "experiments": {
      "typedRoutes": true
    }
  }
}
`,
  },
  {
    name: 'tsconfig.json',
    path: 'tsconfig.json',
    content: `{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "paths": {
      "@/*": ["./*"]
    }
  },
  "include": ["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"]
}
`,
  },
  {
    name: '_layout.tsx',
    path: 'app/_layout.tsx',
    content: `import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </>
  );
}
`,
  },
  {
    name: 'index.tsx',
    path: 'app/(tabs)/index.tsx',
    content: `import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

export default function HomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>APEX · SPYRO COMPANIES</Text>
      <Text style={styles.title}>Build something great.</Text>
      <Text style={styles.body}>
        This Expo SDK 58 app is ready for your features. Edit this screen or add new routes under app/.
      </Text>
      <Link href="/explore" style={styles.link}>
        Explore the second tab
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
    backgroundColor: '#0b1020',
  },
  eyebrow: {
    color: '#8aa0ff',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  title: {
    color: '#ffffff',
    fontSize: 34,
    fontWeight: '800',
  },
  body: {
    color: '#c7d0e8',
    fontSize: 16,
    lineHeight: 24,
  },
  link: {
    color: '#8aa0ff',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 8,
  },
});
`,
  },
  {
    name: '_layout.tsx',
    path: 'app/(tabs)/_layout.tsx',
    content: `import { Tabs } from 'expo-router';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#8aa0ff',
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
    </Tabs>
  );
}
`,
  },
  {
    name: 'explore.tsx',
    path: 'app/(tabs)/explore.tsx',
    content: `import { StyleSheet, Text, View } from 'react-native';

export default function ExploreScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Explore</Text>
      <Text style={styles.body}>
        Add more routes in app/(tabs), shared components in components/, and hooks in hooks/.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
    backgroundColor: '#111827',
  },
  title: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '800',
  },
  body: {
    color: '#c7d0e8',
    fontSize: 16,
    lineHeight: 24,
  },
});
`,
  },
  {
    name: '+not-found.tsx',
    path: 'app/+not-found.tsx',
    content: `import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={styles.container}>
        <Text style={styles.title}>This screen does not exist.</Text>
        <Link href="/" style={styles.link}>
          Go home
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  link: {
    marginTop: 16,
    color: '#6366f1',
    fontSize: 16,
  },
});
`,
  },
  {
    name: '.gitignore',
    path: '.gitignore',
    content: `node_modules/
.expo/
dist/
npm-debug.log*
yarn-debug.log*
yarn-error.log*
.env*.local
.DS_Store
`,
  },
  {
    name: 'README.md',
    path: 'README.md',
    content: `# Apex Expo App

A current Expo managed-workflow starter generated by Apex by Spyro Companies.

- Expo SDK: ${APEX_EXPO_SDK}
- Expo Router: ${APEX_EXPO_ROUTER}
- React Native: 0.88.1

## Run

\`\`\`bash
npm install
npm start
\`\`\`

Scan the QR code with Expo Go or a development build. For production-grade apps with custom native modules, create a development build with EAS.

## Structure

- \`app/(tabs)/index.tsx\` — home route
- \`app/(tabs)/explore.tsx\` — second tab
- \`app/+not-found.tsx\` — 404 route
`,
  },
  {
    name: 'prompt',
    path: '.bolt/prompt',
    content: `This is an Apex-generated Expo SDK ${APEX_EXPO_SDK} project using Expo Router ${APEX_EXPO_ROUTER}.

Rules:
- Keep Expo SDK 58 versions aligned; use \`npx expo install <package>\` when adding Expo modules.
- Put routes in \`app/\`, with the home screen at \`app/(tabs)/index.tsx\`.
- Do not downgrade Expo, Expo Router, React Native, or React.
- Do not create binary image assets. Use text-based UI, existing system icons, or vector/SVG markup.
- Keep components typed with TypeScript and use the \`@/\` path alias for local imports.
- After changes, run \`npm install\` if dependencies changed, then \`npm start\` and fix any reported errors.
`,
  },
];
