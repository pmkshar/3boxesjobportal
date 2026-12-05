import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'verification_screen.dart';
import 'login_screen.dart';

/// Kit "Create your Personal Account" screen — full name, email, phone,
/// password + confirm; on success the app asks for the e-mail OTP code.
class SignupScreen extends StatefulWidget {
  const SignupScreen({super.key});
  @override
  State<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends State<SignupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();
  bool _loading = false;
  bool _obscure = true;

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      final result = await ApiService.register({
        'name': _nameCtrl.text.trim(),
        'email': _emailCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'password': _passwordCtrl.text,
        'role': 'JOB_SEEKER',
      });
      if (!mounted) return;
      if (result['success'] == true || result['token'] != null || result['requiresEmailVerification'] != null) {
        Navigator.of(context).pushReplacement(MaterialPageRoute(
          builder: (_) => VerificationScreen(email: _emailCtrl.text.trim(), justRegistered: true),
        ));
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text((result['message'] ?? result['error'] ?? 'Registration failed').toString()),
          backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ));
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Network error. Please check your connection.'),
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
        backgroundColor: Colors.white,
        foregroundColor: Kit.navy,
        elevation: 0,
        leading: IconButton(icon: const Icon(Icons.arrow_back_ios_new, size: 18), onPressed: () => Navigator.of(context).maybePop()),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 8),
          child: Form(
            key: _formKey,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Create your\nPersonal Account', style: Kit.h1),
              const SizedBox(height: 6),
              const Text('Free forever — no charges, no credit card.', style: Kit.small),
              const SizedBox(height: 22),
              TextFormField(
                controller: _nameCtrl,
                validator: (v) => (v == null || v.trim().isEmpty) ? 'Full name is required' : null,
                decoration: Kit.field('Full name', icon: Icons.person_outline),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _emailCtrl,
                keyboardType: TextInputType.emailAddress,
                validator: (v) => (v == null || !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim()))
                    ? 'Enter a valid email address' : null,
                decoration: Kit.field('Email address', icon: Icons.mail_outline),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _phoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: Kit.field('Phone (optional)', icon: Icons.phone_outlined),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _passwordCtrl,
                obscureText: _obscure,
                validator: (v) => (v == null || v.length < 6) ? 'At least 6 characters' : null,
                decoration: Kit.field('Password', icon: Icons.lock_outline,
                    suffix: IconButton(
                      icon: Icon(_obscure ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 20, color: Kit.muted),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    )),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _confirmCtrl,
                obscureText: true,
                validator: (v) => (v != _passwordCtrl.text) ? 'Passwords do not match' : null,
                decoration: Kit.field('Confirm password', icon: Icons.lock_outline),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity, height: 50,
                child: ElevatedButton(
                  onPressed: _loading ? null : _submit,
                  child: _loading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                      : const Text('Create Account'),
                ),
              ),
              const SizedBox(height: 16),
              Center(
                child: GestureDetector(
                  onTap: () => Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const LoginScreen())),
                  child: RichText(
                    text: const TextSpan(
                      style: TextStyle(fontSize: 13, color: Kit.muted, fontFamily: 'Poppins'),
                      children: [
                        TextSpan(text: 'Already registered? '),
                        TextSpan(text: 'Login', style: TextStyle(color: Kit.primary, fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ]),
          ),
        ),
      ),
    );
  }
}
