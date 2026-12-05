import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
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

  String? _avatar;
  bool _uploadingPhoto = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// Profile photo: pick from gallery or camera, downsize on-device, save as
  /// a small data URI on the account — the same photo shows on the web app.
  Future<void> _changePhoto() async {
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_library_outlined, color: Kit.primary),
              title: const Text('Choose from gallery'), onTap: () => Navigator.pop(ctx, ImageSource.gallery)),
          ListTile(leading: const Icon(Icons.camera_alt_outlined, color: Kit.primary),
              title: const Text('Take a photo'), onTap: () => Navigator.pop(ctx, ImageSource.camera)),
        ]),
      ),
    );
    if (source == null) return;
    try {
      final picked = await ImagePicker().pickImage(
          source: source, maxWidth: 512, maxHeight: 512, imageQuality: 72);
      if (picked == null) return;
      setState(() => _uploadingPhoto = true);
      final bytes = await File(picked.path).length() > 0 ? await File(picked.path).readAsBytes() : <int>[];
      final dataUrl = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      final response = await ApiService.uploadAvatar(dataUrl);
      if (!mounted) return;
      if (response['ok'] == true) {
        setState(() => _avatar = dataUrl);
        _snackMsg('Profile photo updated', Kit.green);
      } else {
        _snackMsg((response['error'] ?? 'Could not save the photo').toString());
      }
    } catch (e) {
      _snackMsg('Could not update the photo — try again');
    } finally {
      if (mounted) setState(() => _uploadingPhoto = false);
    }
  }

  void _snackMsg(String message, [Color color = Kit.red]) {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message), backgroundColor: color,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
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
                  child: GestureDetector(
                    onTap: _uploadingPhoto ? null : _changePhoto,
                    child: Stack(children: [
                      KitAvatar(avatar: _avatar, name: _nameCtrl.text, size: 84),
                      Positioned(
                        right: 0, bottom: 0,
                        child: Container(
                          width: 28, height: 28,
                          decoration: const BoxDecoration(color: Kit.orange, shape: BoxShape.circle),
                          child: _uploadingPhoto
                              ? const Padding(padding: EdgeInsets.all(6), child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : const Icon(Icons.camera_alt, size: 15, color: Colors.white),
                        ),
                      ),
                    ]),
                  ),
                ),
                const SizedBox(height: 4),
                const Center(child: Text('Tap the camera to change your photo', style: Kit.small)),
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
