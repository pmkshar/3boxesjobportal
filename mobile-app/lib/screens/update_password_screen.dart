import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit "Update Password" — current / new / confirm, live change-password API.
class UpdatePasswordScreen extends StatefulWidget {
  const UpdatePasswordScreen({super.key});
  @override
  State<UpdatePasswordScreen> createState() => _UpdatePasswordScreenState();
}

class _UpdatePasswordScreenState extends State<UpdatePasswordScreen> {
  final _currentCtrl = TextEditingController();
  final _newCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  bool _loading = false;
  String? _userId;

  @override
  void initState() {
    super.initState();
    _loadUser();
  }

  Future<void> _loadUser() async {
    final me = await ApiService.restoreSession();
    if (mounted) setState(() => _userId = (me?['id'] ?? me?['user']?['id'])?.toString());
  }

  Future<void> _submit() async {
    if (_newCtrl.text.length < 6) { _snack('New password needs at least 6 characters', Kit.orange); return; }
    if (_newCtrl.text != _confirmCtrl.text) { _snack('Passwords do not match', Kit.orange); return; }
    if (_userId == null) { _snack('Session lost — please log in again', Kit.red); return; }
    setState(() => _loading = true);
    try {
      final result = await ApiService.changePassword(_userId!, _currentCtrl.text, _newCtrl.text);
      if (!mounted) return;
      if (result['success'] == true || result['ok'] == true || result['message'] != null && result['error'] == null) {
        _snack(result['message']?.toString() ?? 'Password updated!', Kit.green);
        _currentCtrl.clear(); _newCtrl.clear(); _confirmCtrl.clear();
      } else {
        _snack((result['error'] ?? 'Could not update the password').toString(), Kit.red);
      }
    } catch (e) {
      _snack('Network error — please try again', Kit.red);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _snack(String msg, Color color) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg), backgroundColor: color, behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Update Password')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(controller: _currentCtrl, obscureText: true, decoration: Kit.field('Current password', icon: Icons.lock_outline)),
          const SizedBox(height: 14),
          TextField(controller: _newCtrl, obscureText: true, decoration: Kit.field('New password', icon: Icons.lock_outline)),
          const SizedBox(height: 14),
          TextField(controller: _confirmCtrl, obscureText: true, decoration: Kit.field('Confirm password', icon: Icons.lock_outline)),
          const SizedBox(height: 22),
          SizedBox(height: 50, child: ElevatedButton(
            onPressed: _loading ? null : _submit,
            child: _loading
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                : const Text('Update'),
          )),
        ],
      ),
    );
  }
}
