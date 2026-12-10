import 'package:flutter/material.dart';
import 'dart:async';

import 'package:url_launcher/url_launcher.dart';
import 'package:local_auth/local_auth.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'main_navigation.dart';
import 'signup_screen.dart';
import 'reset_password_screen.dart';

/// Kit "Login to your Personal Account" — logo, email/password, remember-me,
/// Google sign-in, biometric unlock and the 2FA OTP step. All wired live.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _rememberMe = false;
  bool _loading = false;
  bool _obscure = true;
  bool _canBiometric = false;

  @override
  void initState() {
    super.initState();
    _loadRemembered();
    _checkBiometric();
  }

  Future<void> _loadRemembered() async {
    final prefs = await ApiService.prefs;
    final remembered = prefs.getBool('remember_me') ?? false;
    final savedEmail = prefs.getString('remembered_email');
    if (remembered && savedEmail != null && mounted) {
      setState(() {
        _rememberMe = true;
        _emailCtrl.text = savedEmail;
      });
    }
  }

  /// Biometric unlock is offered whenever a session token is stored and the
  /// device supports it (same rule as v5).
  Future<void> _checkBiometric() async {
    try {
      if (!ApiService.hasToken) return;
      final localAuth = LocalAuthentication();
      final supported = await localAuth.isDeviceSupported();
      if (supported && mounted) setState(() => _canBiometric = true);
    } catch (_) {}
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      final result = await ApiService.login(_emailCtrl.text.trim(), _passwordCtrl.text);
      if (!mounted) return;
      if (result['token'] != null) {
        final prefs = await ApiService.prefs;
        if (_rememberMe) {
          await prefs.setString('remembered_email', _emailCtrl.text.trim());
          await prefs.setBool('remember_me', true);
        } else {
          await prefs.remove('remembered_email');
          await prefs.setBool('remember_me', false);
        }
        Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const MainNavigation()));
      } else if (result['requires2FA'] == true && result['tempToken'] != null) {
        setState(() => _loading = false);
        await _showOtpSheet(result['tempToken'] as String);
      } else if (result['requiresEmailVerification'] == true) {
        _snack('Verify your e-mail first — we sent you a code.', Kit.orange);
      } else {
        _snack((result['error'] ?? 'Login failed. Please try again.').toString(), Kit.red);
      }
    } catch (e) {
      _snack('Network error. Please check your connection.', Kit.red);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  // ── Google sign-in via browser pairing ─────────────────────────────
  // The native google_sign_in plugin needs an Android OAuth client registered
  // for this app's package + signing SHA-1 in Google Cloud; without it every
  // attempt fails (DEVELOPER_ERROR). Instead we reuse the website's working
  // Google sign-in: open 3boxesjobs.com/link-device, the user signs in there,
  // and types the 6-character pairing code here to receive the session.
  Future<void> _handleGoogleLogin() async {
    final linkUrl = Uri.parse('${ApiService.baseUrl}/link-device');
    try {
      final launched = await launchUrl(linkUrl, mode: LaunchMode.externalApplication);
      if (!launched) throw 'could not open browser';
    } catch (_) {
      _snack('Could not open the browser — visit 3boxesjobs.com/link-device', Kit.orange);
      return;
    }
    if (!mounted) return;
    await _showPairingSheet();
  }

  Future<void> _showPairingSheet() async {
    final codeCtrl = TextEditingController();
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      isDismissible: false,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(24, 24, 24, MediaQuery.of(sheetContext).viewInsets.bottom + 24),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Connect your account', style: Kit.h2),
            const SizedBox(height: 6),
            const Text(
              'The 3 Boxes Jobs website just opened in your browser. Sign in there with Google, then type the 6-character code it shows you here.',
              style: Kit.small,
            ),
            const SizedBox(height: 16),
            TextField(
              controller: codeCtrl,
              autofocus: true,
              maxLength: 6,
              textCapitalization: TextCapitalization.characters,
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 8, color: Kit.navy),
              decoration: Kit.field('Code from website', icon: Icons.vpn_key_outlined, counterText: ''),
              onChanged: (v) => setSheetState(() {}),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: codeCtrl.text.trim().length == 6
                    ? () => _connectWithCode(sheetContext, codeCtrl.text.trim().toUpperCase(), setSheetState)
                    : null,
                child: const Text('Connect app'),
              ),
            ),
            const SizedBox(height: 8),
            Center(
              child: TextButton(
                onPressed: () => Navigator.of(sheetContext).pop(),
                child: const Text('Cancel', style: TextStyle(color: Kit.muted)),
              ),
            ),
          ]),
        ),
      ),
    );
  }

  Future<void> _connectWithCode(
    BuildContext sheetContext,
    String code,
    void Function(void Function()) setSheetState,
  ) async {
    setSheetState(() {});
    bool ok = false;
    Map<String, dynamic> result = {};
    // Poll briefly — the code exists as soon as the website shows it.
    // 90 s: typing a 6-character code after switching back to the app can
    // easily take longer than the old 24 s window.
    final deadline = DateTime.now().add(const Duration(seconds: 90));
    while (DateTime.now().isBefore(deadline)) {
      result = await ApiService.claimDevicePairing(code);
      if (result['token'] != null) { ok = true; break; }
      await Future.delayed(const Duration(milliseconds: 2500));
    }
    if (!sheetContext.mounted) return;
    if (ok) {
      Navigator.of(sheetContext).pop();
      if (!mounted) return;
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const MainNavigation()));
    } else {
      setSheetState(() {});
      ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(
        content: Text((result['error'] ?? 'Could not find that code — finish signing in on the website first').toString()),
        backgroundColor: Kit.red,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ));
    }
  }

  // ── Biometric unlock (restored from v5 flow) ──
  Future<void> _handleBiometricLogin() async {
    try {
      if (!ApiService.hasToken) {
        _snack('Log in with your password once — biometric unlock becomes available afterwards.', Kit.orange);
        return;
      }
      final localAuth = LocalAuthentication();
      final supported = await localAuth.isDeviceSupported();
      if (!supported) {
        _snack('This device does not support biometric authentication.', Kit.orange);
        return;
      }
      final ok = await localAuth.authenticate(
        localizedReason: 'Unlock 3 Boxes Jobs',
        options: const AuthenticationOptions(biometricOnly: false, stickyAuth: true),
      );
      if (!ok || !mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const MainNavigation()));
    } catch (e) {
      _snack('Biometric authentication is not available right now.', Kit.orange);
    }
  }

  Future<void> _showOtpSheet(String tempToken) async {
    final otpCtrl = TextEditingController();
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.fromLTRB(24, 24, 24, MediaQuery.of(sheetContext).viewInsets.bottom + 24),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Enter your 6-digit code', style: Kit.h2),
          const SizedBox(height: 6),
          const Text('Open your authenticator app and type the current code.', style: Kit.small),
          const SizedBox(height: 16),
          TextField(
            controller: otpCtrl,
            keyboardType: TextInputType.number,
            maxLength: 6,
            decoration: Kit.field('6 digit code', icon: Icons.password_outlined),
          ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () async {
                final result = await ApiService.loginWithOtp(tempToken, otpCtrl.text.trim());
                if (!sheetContext.mounted) return;
                if (result['token'] != null) {
                  Navigator.of(sheetContext).pop();
                  if (!mounted) return;
                  Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const MainNavigation()));
                } else {
                  ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(
                    content: Text((result['error'] ?? 'Invalid code').toString()),
                    backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
                  ));
                }
              },
              child: const Text('Verify & Sign In'),
            ),
          ),
        ]),
      ),
    );
  }

  void _snack(String message, Color color) {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message), backgroundColor: color,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 20),
          child: Form(
            key: _formKey,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Center(child: KitLogo(size: 64)),
              const SizedBox(height: 14),
              const Text('Login to your\nPersonal Account', style: Kit.h1),
              const SizedBox(height: 22),
              TextFormField(
                controller: _emailCtrl,
                keyboardType: TextInputType.emailAddress,
                validator: (v) => (v == null || !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim()))
                    ? 'Enter a valid email address' : null,
                decoration: Kit.field('Email address', icon: Icons.mail_outline),
              ),
              const SizedBox(height: 14),
              TextFormField(
                controller: _passwordCtrl,
                obscureText: _obscure,
                validator: (v) => (v == null || v.isEmpty) ? 'Password is required' : null,
                decoration: Kit.field('Password', icon: Icons.lock_outline,
                    suffix: IconButton(
                      icon: Icon(_obscure ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                          size: 20, color: Kit.muted),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    )),
              ),
              const SizedBox(height: 8),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                GestureDetector(
                  onTap: () => setState(() => _rememberMe = !_rememberMe),
                  child: Row(children: [
                    Container(
                      width: 18, height: 18,
                      decoration: BoxDecoration(
                        color: _rememberMe ? Kit.primary : Colors.white,
                        border: Border.all(color: _rememberMe ? Kit.primary : Kit.border, width: 1.4),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: _rememberMe ? const Icon(Icons.check, size: 13, color: Colors.white) : const SizedBox(),
                    ),
                    const SizedBox(width: 8),
                    const Text('Remember me', style: Kit.small),
                  ]),
                ),
                GestureDetector(
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ResetPasswordScreen())),
                  child: const Text('Forgot password?', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Kit.primary)),
                ),
              ]),
              const SizedBox(height: 22),
              SizedBox(
                width: double.infinity, height: 50,
                child: ElevatedButton(
                  onPressed: _loading ? null : _submit,
                  child: _loading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                      : const Text('Login'),
                ),
              ),
              const SizedBox(height: 18),
              KitSocialRow(onGoogle: _handleGoogleLogin, onBiometric: _canBiometric ? _handleBiometricLogin : _handleBiometricLogin),
              const SizedBox(height: 16),
              Center(
                child: GestureDetector(
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SignupScreen())),
                  child: RichText(
                    text: const TextSpan(
                      style: TextStyle(fontSize: 13, color: Kit.muted, fontFamily: 'Poppins'),
                      children: [
                        TextSpan(text: "Don't have an account? "),
                        TextSpan(text: 'Sign Up', style: TextStyle(color: Kit.primary, fontWeight: FontWeight.w700)),
                      ],
                    ),
                  ),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
