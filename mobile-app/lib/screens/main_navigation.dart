import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'home_screen.dart';
import 'find_jobs_screen.dart';
import 'notifications_screen.dart';
import 'saved_jobs_screen.dart';
import 'settings_screen.dart';
import 'applications_tracker_screen.dart';

/// Kit bottom navigation: Home · Jobs · (center) · Saved · Profile with the
/// blue rounded bar and the floating centre button (Applications tracker).
class MainNavigation extends StatefulWidget {
  const MainNavigation({super.key});
  @override
  State<MainNavigation> createState() => _MainNavigationState();
}

class _MainNavigationState extends State<MainNavigation> {
  int _index = 0;
  String _userName = '';
  String _userLocation = '';
  int _unread = 0;

  @override
  void initState() {
    super.initState();
    _loadUser();
    _loadUnread();
  }

  Future<void> _loadUser() async {
    final me = await ApiService.restoreSession();
    if (mounted) {
      setState(() {
        _userName = (me?['name'] ?? me?['user']?['name'] ?? '').toString();
        _userLocation = (me?['location'] ?? me?['user']?['location'] ?? '').toString();
      });
    }
  }

  Future<void> _loadUnread() async {
    try {
      final data = await ApiService.getNotifications();
      if (mounted) setState(() => _unread = (data['unreadCount'] as num?)?.toInt() ?? 0);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    final pages = <Widget>[
      HomeScreen(userName: _userName),
      const FindJobsScreen(),
      const SavedJobsScreen(),
      SettingsScreen(userName: _userName, userLocation: _userLocation),
    ];
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: IndexedStack(index: _index, children: [
        pages[0], pages[1],
        // Centre tab shows the applications tracker (kit "Your Application")
        const ApplicationsTrackerScreen(),
        pages[2], pages[3],
      ]),
      floatingActionButton: FloatingActionButton(
        backgroundColor: Kit.orange,
        child: Badge(
          isLabelVisible: _unread > 0,
          label: Text('$_unread'),
          backgroundColor: Kit.red,
          child: const Icon(Icons.notifications_none, color: Colors.white),
        ),
        onPressed: () async {
          await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen()));
          _loadUnread();
        },
      ),
      floatingActionButtonLocation: FloatingActionButtonLocation.centerDocked,
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFF1D1F29) : Kit.primary,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(0)),
        ),
        child: BottomNavigationBar(
          type: BottomNavigationBarType.fixed,
          backgroundColor: Colors.transparent,
          elevation: 0,
          selectedItemColor: Colors.white,
          unselectedItemColor: Colors.white.withOpacity(0.62),
          selectedFontSize: 11,
          unselectedFontSize: 11,
          currentIndex: _index,
          onTap: (i) {
            if (i == 1) {
              Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FindJobsScreen()));
              return;
            }
            setState(() { _index = i < 1 ? i : i - 1; });
          },
          items: const [
            BottomNavigationBarItem(icon: Icon(Icons.home_outlined), activeIcon: Icon(Icons.home), label: 'Home'),
            BottomNavigationBarItem(icon: Icon(Icons.search_outlined), label: 'Jobs'),
            BottomNavigationBarItem(icon: Icon(Icons.article_outlined), label: 'Applied'),
            BottomNavigationBarItem(icon: Icon(Icons.bookmark_border), label: 'Saved'),
            BottomNavigationBarItem(icon: Icon(Icons.person_outline), label: 'Profile'),
          ],
        ),
      ),
    );
  }
}
