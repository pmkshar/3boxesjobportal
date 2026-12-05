import 'package:flutter/material.dart';
import 'services/api_service.dart';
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
    return MaterialApp(
      title: '3 Boxes Jobs',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        fontFamily: 'Poppins',
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0F5F45),
          primary: const Color(0xFF0B4A36),
          secondary: const Color(0xFF0F5F45),
          tertiary: const Color(0xFFF26405),
          brightness: Brightness.light,
        ),
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFFF7FAF8),
        appBarTheme: const AppBarTheme(
          centerTitle: true,
          elevation: 0,
          backgroundColor: Color(0xFF0B4A36),
          foregroundColor: Colors.white,
        ),
        navigationBarTheme: NavigationBarThemeData(
          backgroundColor: Colors.white,
          indicatorColor: const Color(0xFF0F5F45).withOpacity(0.12),
          labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
            fontSize: 11,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w400,
            color: states.contains(WidgetState.selected) ? const Color(0xFF0B4A36) : Colors.grey.shade600,
          )),
        ),
      ),
      home: const AuthGate(),
      routes: {
        '/login': (context) => const LoginScreen(),
        '/home': (context) => const MainNavigation(),
      },
    );
  }
}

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
    _checkAuth();
  }

  Future<void> _checkAuth() async {
    await ApiService.init();
    // Remember-me session restore: validate the stored token against the
    // API; when it is valid the user lands straight in the app instead of
    // the login screen.
    final user = await ApiService.restoreSession();
    if (!mounted) return;
    setState(() => _checking = false);
    if (user != null && ApiService.hasToken) {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const MainNavigation()),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(color: Color(0xFF0F5F45)),
        ),
      );
    }
    // Restore succeeded → _checkAuth already pushed MainNavigation; a missing
    // or rejected token falls through to the login screen.
    return const LoginScreen();
  }
}
