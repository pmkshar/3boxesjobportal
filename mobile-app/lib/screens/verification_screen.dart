import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'login_screen.dart';

/// Kit "Verification" screen — type the 6-digit code we e-mailed you.
/// [justRegistered] shows the signup copy; otherwise it is the re-send path.
class VerificationScreen extends StatefulWidget {
  final String email;
  final bool justRegistered;
  const VerificationScreen({super.key, required this.email, this.justRegistered = false});
  @override
  State<VerificationScreen> createState() => _VerificationScreenState();
}

class _VerificationScreenState extends State<VerificationScreen> {
  final List<TextEditingController> _digitCtrls =
      List.generate(6, (_) => TextEditingController());
  final List<FocusNode> _focusNodes = List.generate(6, (_) => FocusNode());
  bool _loading = false;
  String get _code => _digitCtrls.map((c) => c.text).join();

  @override
  void dispose() {
    for (final c in _digitCtrls) { c.dispose(); }
    for (final f in _focusNodes) { f.dispose(); }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_code.length != 6) return;
    setState(() => _loading = true);
    try {
      final result = await ApiService.verifyEmailOtp(widget.email, _code);
      if (!mounted) return;
      final ok = result['verified'] == true || result['success'] == true || result['ok'] == true;
      if (ok) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('E-mail verified! Please log in with your new account.'),
          backgroundColor: Kit.green, behavior: SnackBarBehavior.floating,
        ));
        Navigator.of(context).pushAndRemoveUntil(
          MaterialPageRoute(builder: (_) => const LoginScreen()), (r) => false);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text((result['error'] ?? 'Invalid or expired code').toString()),
          backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
        ));
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Network error. Please try again.'),
        backgroundColor: Kit.red, behavior: SnackBarBehavior.floating,
      ));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _resend() async {
    await ApiService.sendVerificationOtp(widget.email);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text('A fresh 6-digit code is on its way to ${widget.email}.'),
      backgroundColor: Kit.primary, behavior: SnackBarBehavior.floating,
    ));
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
            const Text('Verification', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: Kit.navy)),
            const SizedBox(height: 20),
            const Text('Type your code', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Kit.navy)),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: List.generate(6, (i) => SizedBox(
                width: 46,
                child: TextField(
                  controller: _digitCtrls[i],
                  focusNode: _focusNodes[i],
                  textAlign: TextAlign.center,
                  keyboardType: TextInputType.number,
                  maxLength: 1,
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: Kit.navy),
                  decoration: InputDecoration(
                    counterText: '',
                    contentPadding: const EdgeInsets.symmetric(vertical: 14),
                    filled: true, fillColor: Kit.bg,
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Kit.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: Kit.primary, width: 1.4)),
                  ),
                  onChanged: (v) {
                    if (v.isNotEmpty && i < 5) _focusNodes[i + 1].requestFocus();
                    if (v.isEmpty && i > 0) _focusNodes[i - 1].requestFocus();
                  },
                ),
              )),
            ),
            const SizedBox(height: 14),
            Row(children: [
              const Text("Don't received your code? ", style: Kit.small),
              GestureDetector(onTap: _resend, child: const Text('Resend', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Kit.primary))),
            ]),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity, height: 50,
              child: ElevatedButton(
                onPressed: (_loading || _code.length != 6) ? null : _submit,
                child: _loading
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                    : const Text('Submit'),
              ),
            ),
            const SizedBox(height: 12),
            Center(child: Text('Code sent to ${widget.email}', style: Kit.small)),
          ]),
        ),
      ),
    );
  }
}
