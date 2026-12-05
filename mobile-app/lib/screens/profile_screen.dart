import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit "Edit profile" — personal details saved live via PATCH /api/profile.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});
  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _headlineCtrl = TextEditingController();
  String? _userId;
  bool _loading = true;
  bool _saving = false;
  String? _email;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final me = await ApiService.restoreSession();
      final user = me ?? const {};
      if (mounted) {
        setState(() {
          _userId = (user['id'] ?? user['user']?['id'])?.toString();
          _email = (user['email'] ?? user['user']?['email'])?.toString();
          _nameCtrl.text = (user['name'] ?? user['user']?['name'] ?? '').toString();
          _phoneCtrl.text = (user['phone'] ?? user['user']?['phone'] ?? '').toString();
          _locationCtrl.text = (user['location'] ?? user['user']?['location'] ?? '').toString();
          _headlineCtrl.text = (user['jobSeekerProfile']?['headline'] ?? user['headline'] ?? '').toString();
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save() async {
    if (_nameCtrl.text.trim().isEmpty) return;
    setState(() => _saving = true);
    try {
      final result = await ApiService.updateProfile({
        if (_nameCtrl.text.trim().isNotEmpty) 'name': _nameCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'location': _locationCtrl.text.trim(),
        if (_headlineCtrl.text.trim().isNotEmpty) 'headline': _headlineCtrl.text.trim(),
      });
      if (!mounted) return;
      final ok = result['error'] == null && (result['success'] != false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(ok ? 'Profile saved!' : (result['error'] ?? 'Could not save the profile').toString()),
        backgroundColor: ok ? Kit.green : Kit.red,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Network error — please try again.'),
          backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
        ));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Edit Profile')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Kit.primary))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Center(
                  child: Container(
                    width: 84, height: 84,
                    decoration: BoxDecoration(color: Kit.primary, borderRadius: BorderRadius.circular(42)),
                    child: Center(
                      child: Text(_nameCtrl.text.isEmpty ? 'U' : _nameCtrl.text.substring(0, 1).toUpperCase(),
                          style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: Colors.white)),
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Center(child: Text(_email ?? '', style: Kit.small)),
                const SizedBox(height: 20),
                const Text('Personal Details', style: Kit.h2),
                const SizedBox(height: 12),
                TextField(controller: _nameCtrl, decoration: Kit.field('Full name', icon: Icons.person_outline)),
                const SizedBox(height: 14),
                TextField(controller: _phoneCtrl, keyboardType: TextInputType.phone, decoration: Kit.field('Mobile number', icon: Icons.phone_outlined)),
                const SizedBox(height: 14),
                TextField(controller: _locationCtrl, decoration: Kit.field('Location', icon: Icons.location_on_outlined)),
                const SizedBox(height: 14),
                TextField(controller: _headlineCtrl, decoration: Kit.field('Headline (e.g. UI/UX Designer)', icon: Icons.badge_outlined)),
                const SizedBox(height: 24),
                SizedBox(height: 50, child: ElevatedButton(
                  onPressed: _saving ? null : _save,
                  child: _saving
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                      : const Text('Save'),
                )),
                const SizedBox(height: 12),
              ],
            ),
    );
  }
}
