import 'package:flutter/material.dart';
import 'theme/kit.dart';
import 'services/api_service.dart';
import 'screens/onboarding_screen.dart';
import 'screens/login_screen.dart';
import 'screens/main_navigation.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ApiService.init();
  runApp(const ThreeBoxesJobsApp());
}

class ThreeBoxesJobsApp extends StatelessWidget {
  const ThreeBoxesJobsApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: kitThemeMode,
      builder: (context, mode, _) => MaterialApp(
        title: '3 Boxes Jobs',
        debugShowCheckedModeBanner: false,
        theme: Kit.theme(Brightness.light),
        darkTheme: Kit.theme(Brightness.dark),
        themeMode: mode,
        home: const AuthGate(),
        routes: {
          '/login': (context) => const LoginScreen(),
          '/home': (context) => const MainNavigation(),
        },
      ),
    );
  }
}

/// Splash (kit screen 000) → first-run onboarding → login / restored session.
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});
  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  bool _checking = true;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    final prefs = await ApiService.prefs;
    // Kit splash beat — brief branded pause.
    await Future.delayed(const Duration(milliseconds: 900));
    final seenOnboarding = prefs.getBool('onboarding_seen') ?? false;
    final user = await ApiService.restoreSession();
    if (!mounted) return;
    setState(() => _checking = false);
    if (!seenOnboarding) {
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const OnboardingScreen()));
    } else if (user != null && ApiService.hasToken) {
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const MainNavigation()));
    }
    // No session and onboarding seen → falls through to the login screen.
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return Scaffold(
        backgroundColor: Colors.white,
        body: Center(
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Container(
              width: 96, height: 96,
              decoration: BoxDecoration(color: Kit.primary, borderRadius: BorderRadius.circular(24)),
              child: const Icon(Icons.workspaces_filled, size: 44, color: Colors.white),
            ),
            const SizedBox(height: 20),
            const Text('3 Boxes Jobs', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: Kit.navy)),
            const SizedBox(height: 6),
            const Text("India's First AI-Powered Job Portal", style: Kit.small),
          ]),
        ),
      );
    }
    return const LoginScreen();
  }
}
