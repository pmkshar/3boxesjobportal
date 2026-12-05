import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'login_screen.dart';

/// Three onboarding pages from the kit: fast job search, intelligent app,
/// openings. Shown once (stored flag) before the login screen.
class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});
  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final PageController _pageController = PageController();
  int _index = 0;

  static const List<Map<String, String>> _pages = [
    {
      'title': 'The Fastest Way to\nFind Your Dream Job',
      'body': 'Search thousands of live openings, apply in one tap and track every application in real time.',
    },
    {
      'title': 'The Intelligent Job\nSearch & Posting App',
      'body': 'AI reads every posting and your profile, then ranks the jobs that actually fit you.',
    },
    {
      'title': 'Openings — Find Your\nIdeal Job Right Now!',
      'body': 'Fresh remote and on-site roles across India, updated every day. Start free, no charges.',
    },
  ];

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _markSeen() async {
    final prefs = await ApiService.prefs;
    await prefs.setBool('onboarding_seen', true);
  }

  void _next() {
    _markSeen();
    if (_index == _pages.length - 1) {
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
      return;
    }
    _pageController.nextPage(duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: Column(children: [
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            TextButton(
              onPressed: () async {
                await _markSeen();
                if (!mounted) return;
                Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen()));
              },
              child: const Text('Skip', style: TextStyle(color: Kit.muted)),
            ),
          ]),
          Expanded(
            child: PageView.builder(
              controller: _pageController,
              itemCount: _pages.length,
              onPageChanged: (i) => setState(() => _index = i),
              itemBuilder: (context, i) {
                final page = _pages[i];
                return Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 28),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const KitLogo(size: 56),
                      const SizedBox(height: 22),
                      Container(
                        width: 190, height: 190,
                        decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(48)),
                        child: Icon(
                          [Icons.work_outline, Icons.psychology_outlined, Icons.rocket_launch_outlined][i],
                          size: 84, color: Kit.primary,
                        ),
                      ),
                      const SizedBox(height: 40),
                      Text(page['title']!, textAlign: TextAlign.center, style: Kit.h1),
                      const SizedBox(height: 14),
                      Text(page['body']!, textAlign: TextAlign.center, style: Kit.body),
                    ],
                  ),
                );
              },
            ),
          ),
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 0; i < _pages.length; i++)
              Container(
                width: _index == i ? 22 : 8,
                height: 8,
                margin: const EdgeInsets.symmetric(horizontal: 4),
                decoration: BoxDecoration(
                  color: _index == i ? Kit.primary : Kit.border,
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
          ]),
          const SizedBox(height: 24),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: ElevatedButton(onPressed: _next, child: Text(_index == _pages.length - 1 ? 'Get Started' : 'Next')),
          ),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }
}
