import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit "Reset Password" screen — request the reset link by e-mail.
class ResetPasswordScreen extends StatefulWidget {
  const ResetPasswordScreen({super.key});
  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _emailCtrl = TextEditingController();
  bool _loading = false;
  bool _sent = false;

  Future<void> _submit() async {
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(_emailCtrl.text.trim())) return;
    setState(() => _loading = true);
    try {
      final result = await ApiService.forgotPassword(_emailCtrl.text.trim());
      if (!mounted) return;
      setState(() => _sent = true);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(result['message']?.toString() ?? 'If the address is registered, a reset link is on its way.'),
        backgroundColor: Kit.green, behavior: SnackBarBehavior.floating,
      ));
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Network error. Please try again.'),
        backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
      ));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white, foregroundColor: Kit.navy, elevation: 0,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new, size: 18), onPressed: () => Navigator.of(context).maybePop()),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Reset Password', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: Kit.navy)),
            const SizedBox(height: 8),
            const Text('Enter your e-mail and we will send you a secure link to set a new password.', style: Kit.body),
            const SizedBox(height: 24),
            if (!_sent) ...[
              TextFormField(
                controller: _emailCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: Kit.field('Email address', icon: Icons.mail_outline),
              ),
              const SizedBox(height: 22),
              SizedBox(width: double.infinity, height: 50,
                child: ElevatedButton(
                  onPressed: _loading ? null : _submit,
                  child: _loading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                      : const Text('Send Reset Link'),
                ),
              ),
            ] else ...[
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(14)),
                child: Column(children: const [
                  Icon(Icons.mark_email_read_outlined, size: 44, color: Kit.primary),
                  SizedBox(height: 10),
                  Text('Check your inbox!', style: Kit.h2),
                  SizedBox(height: 6),
                  Text('Open the reset link on this phone to set your new password, then log in as usual.', textAlign: TextAlign.center, style: Kit.body),
                ]),
              ),
            ],
          ]),
        ),
      ),
    );
  }
}
