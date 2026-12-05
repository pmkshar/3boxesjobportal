import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'login_screen.dart';
import 'profile_screen.dart';
import 'update_password_screen.dart';
import 'saved_jobs_screen.dart';
import 'resume_builder_screen.dart';
import 'cv_manager_screen.dart';
import 'applications_tracker_screen.dart';

/// Kit "Setting" screen — profile header + functional rows:
/// Edit profile, Update/Create resume, Notifications toggle, Dark Mode,
/// Password, Language, Log Out. Every row is wired to something real.
class SettingsScreen extends StatefulWidget {
  final String userName;
  final String userLocation;
  const SettingsScreen({super.key, this.userName = '', this.userLocation = ''});
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _notifications = true;
  bool _darkMode = false;
  String _language = 'English';

  @override
  void initState() {
    super.initState();
    _loadPrefs();
  }

  Future<void> _loadPrefs() async {
    final prefs = await ApiService.prefs;
    if (mounted) {
      setState(() {
        _notifications = prefs.getBool('notifications_on') ?? true;
        _darkMode = kitThemeMode.value == ThemeMode.dark;
        _language = prefs.getString('language') ?? 'English';
      });
    }
  }

  Future<void> _toggleNotifications(bool v) async {
    final prefs = await ApiService.prefs;
    await prefs.setBool('notifications_on', v);
    setState(() => _notifications = v);
  }

  Future<void> _toggleDarkMode(bool v) async {
    final prefs = await ApiService.prefs;
    await prefs.setBool('dark_mode', v);
    kitThemeMode.value = v ? ThemeMode.dark : ThemeMode.light;
    setState(() => _darkMode = v);
  }

  Future<void> _pickLanguage() async {
    await showDialog(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Language'),
        backgroundColor: Colors.white,
        children: ['English', 'हिन्दी', 'தமிழ்', 'తెలుగు'].map((lang) => SimpleDialogOption(
          onPressed: () async {
            final prefs = await ApiService.prefs;
            await prefs.setString('language', lang);
            if (mounted) setState(() => _language = lang);
            Navigator.of(ctx).pop();
          },
          child: Text(lang, style: TextStyle(
            fontWeight: lang == _language ? FontWeight.w700 : FontWeight.w400,
            color: lang == _language ? Kit.primary : Kit.navy)),
        )).toList(),
      ),
    );
  }

  Future<void> _logout() async {
    await ApiService.clearToken();
    if (!mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(builder: (_) => const LoginScreen()), (r) => false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: SingleChildScrollView(
        child: Column(children: [
          // Blue profile header (kit screens 008/101)
          Container(
            padding: EdgeInsets.fromLTRB(20, MediaQuery.of(context).padding.top + 16, 20, 24),
            color: Kit.primary,
            child: Row(children: [
              Container(
                width: 54, height: 54,
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(27)),
                child: Center(
                  child: Text(widget.userName.isEmpty ? 'U' : widget.userName.substring(0, 1).toUpperCase(),
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Kit.primary)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(widget.userName.isEmpty ? 'Your profile' : widget.userName,
                    style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Colors.white)),
                Text(widget.userLocation.isEmpty ? 'Job Seeker' : widget.userLocation,
                    style: TextStyle(fontSize: 12, color: Colors.white.withOpacity(0.85))),
              ])),
              IconButton(
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProfileScreen())),
                icon: const Icon(Icons.settings_outlined, color: Colors.white),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Setting', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: Kit.navy)),
              const SizedBox(height: 14),
              KitListRow(icon: Icons.person_outline, label: 'Edit profile',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProfileScreen()))),
              KitListRow(icon: Icons.description_outlined, label: 'Update your resume',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ResumeBuilderScreen()))),
              KitListRow(icon: Icons.post_add_outlined, label: 'Create your resume',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CvManagerScreen()))),
              KitListRow(icon: Icons.bookmark_border, label: 'Saved jobs',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SavedJobsScreen()))),
              KitListRow(icon: Icons.article_outlined, label: 'Your applications',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ApplicationsTrackerScreen()))),
              KitListRow(icon: Icons.notifications_none, label: 'Notification',
                  control: Switch(value: _notifications, activeColor: Kit.primary, onChanged: _toggleNotifications)),
              KitListRow(icon: Icons.dark_mode_outlined, label: 'Dark Mode',
                  control: Switch(value: _darkMode, activeColor: Kit.primary, onChanged: _toggleDarkMode)),
              KitListRow(icon: Icons.lock_outline, label: 'Password',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const UpdatePasswordScreen()))),
              KitListRow(icon: Icons.translate_outlined, label: 'Language',
                  control: Text(_language, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Kit.muted)),
                  onTap: _pickLanguage),
              KitListRow(icon: Icons.logout, label: 'Log Out', onTap: _logout),
              const SizedBox(height: 8),
              Center(child: Text('3 Boxes Jobs · Free forever', style: Kit.small)),
            ]),
          ),
        ]),
      ),
    );
  }
}
