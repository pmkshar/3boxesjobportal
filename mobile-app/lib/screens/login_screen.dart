import 'package:flutter/material.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:local_auth/local_auth.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/api_service.dart';
import 'main_navigation.dart';

/// Login / Registration screen for the 3 Boxes Jobs Portal.
///
/// Three role tabs – Candidate, Company, Super Admin – each with a
/// Login and Register form.  After a successful login the user is
/// forwarded to [MainNavigation].
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen>
    with SingleTickerProviderStateMixin {
  // ── Tab controller (3 role tabs) ──
  late final TabController _tabController;

  // ── Form keys ──
  final _loginFormKey = GlobalKey<FormState>();
  final _registerFormKey = GlobalKey<FormState>();

  // ── Login controllers ──
  final _loginEmailCtrl = TextEditingController();
  final _loginPasswordCtrl = TextEditingController();

  // ── Register controllers ──
  final _regNameCtrl = TextEditingController();
  final _regEmailCtrl = TextEditingController();
  final _regPasswordCtrl = TextEditingController();
  final _regConfirmPasswordCtrl = TextEditingController();

  // ── UI state ──
  bool _isLoading = false;
  bool _obscureLoginPassword = true;
  bool _obscureRegPassword = true;
  bool _obscureRegConfirmPassword = true;
  bool _rememberMe = false;
  bool _isLoginMode = true; // true = login, false = register

  // ── Role mapping ──
  static const _roles = ['candidate', 'company', 'super_admin'];
  static const _tabLabels = ['Candidate', 'Company', 'Super Admin'];
  static const _tabIcons = [
    Icons.person_outline,
    Icons.business_outlined,
    Icons.admin_panel_settings_outlined,
  ];

  // ── Brand colours from logo ──
  static const _primaryColor = Color(0xFF0B4A36);
  static const _accentGreen = Color(0xFF0F5F45);
  static const _orangeAccent = Color(0xFFF26405);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) setState(() {});
    });
    _loadSavedCredentials();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _loginEmailCtrl.dispose();
    _loginPasswordCtrl.dispose();
    _regNameCtrl.dispose();
    _regEmailCtrl.dispose();
    _regPasswordCtrl.dispose();
    _regConfirmPasswordCtrl.dispose();
    super.dispose();
  }

  // Persist / restore "Remember me" email
  Future<void> _loadSavedCredentials() async {
    final prefs = await SharedPreferences.getInstance();
    final savedEmail = prefs.getString('remembered_email');
    final remembered = prefs.getBool('remember_me') ?? false;
    if (remembered && savedEmail != null) {
      _loginEmailCtrl.text = savedEmail;
      setState(() => _rememberMe = true);
    }
  }

  Future<void> _saveCredentials() async {
    final prefs = await SharedPreferences.getInstance();
    if (_rememberMe) {
      await prefs.setString('remembered_email', _loginEmailCtrl.text.trim());
      await prefs.setBool('remember_me', true);
    } else {
      await prefs.remove('remembered_email');
      await prefs.setBool('remember_me', false);
    }
  }

  // Helpers
  String get _currentRole => _roles[_tabController.index];

  void _showError(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: Colors.red.shade700,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      ),
    );
  }

  void _showSuccess(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: _accentGreen,
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      ),
    );
  }

  // Login
  Future<void> _handleLogin() async {
    if (!_loginFormKey.currentState!.validate()) return;

    setState(() => _isLoading = true);

    try {
      final result = await ApiService.login(
        _loginEmailCtrl.text.trim(),
        _loginPasswordCtrl.text,
        role: _currentRole,
      );

      if (!mounted) return;

      if (result['token'] != null) {
        await _saveCredentials();
        _showSuccess('Welcome back!');
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const MainNavigation()),
        );
      } else if (result['requires2FA'] == true && result['tempToken'] != null) {
        setState(() => _isLoading = false);
        await _showOtpDialog(result['tempToken'] as String);
      } else if (result['requiresEmailVerification'] == true) {
        _showError('Your e-mail address is not verified yet — open the verification link we e-mailed you, then log in again.');
      } else {
        // The API reports the real reason under "error" — surface it instead
        // of a generic message so lockouts / wrong passwords are distinguishable.
        final reason = (result['error'] ?? result['message'])?.toString();
        _showError(reason ?? 'Login failed. Please try again.');
      }
    } catch (e) {
      _showError('Network error. Please check your connection.');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  // Register
  Future<void> _handleRegister() async {
    if (!_registerFormKey.currentState!.validate()) return;

    setState(() => _isLoading = true);

    try {
      final result = await ApiService.register({
        'name': _regNameCtrl.text.trim(),
        'email': _regEmailCtrl.text.trim(),
        'password': _regPasswordCtrl.text,
        'role': _currentRole,
      });

      if (!mounted) return;

      if (result['success'] == true || result['token'] != null) {
        _showSuccess('Registration successful! You can now log in.');
        _clearRegisterFields();
        setState(() => _isLoginMode = true);
      } else {
        _showError(result['message'] ?? 'Registration failed. Please try again.');
      }
    } catch (e) {
      _showError('Network error. Please check your connection.');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _clearRegisterFields() {
    _regNameCtrl.clear();
    _regEmailCtrl.clear();
    _regPasswordCtrl.clear();
    _regConfirmPasswordCtrl.clear();
  }

  // Validation helpers
  String? _validateEmail(String? value) {
    if (value == null || value.trim().isEmpty) return 'Email is required';
    final regex = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
    if (!regex.hasMatch(value.trim())) return 'Enter a valid email address';
    return null;
  }

  String? _validatePassword(String? value) {
    if (value == null || value.isEmpty) return 'Password is required';
    if (value.length < 6) return 'Password must be at least 6 characters';
    return null;
  }

  String? _validateConfirmPassword(String? value) {
    if (value == null || value.isEmpty) return 'Confirm your password';
    if (value != _regPasswordCtrl.text) return 'Passwords do not match';
    return null;
  }

  String? _validateName(String? value) {
    if (value == null || value.trim().isEmpty) return 'Name is required';
    if (value.trim().length < 2) return 'Name must be at least 2 characters';
    return null;
  }

  // Build
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24),
          child: Column(
            children: [
              const SizedBox(height: 30),
              _buildBranding(),
              const SizedBox(height: 20),
              _buildHeroImage(),
              const SizedBox(height: 24),
              _buildRoleTabs(),
              const SizedBox(height: 24),
              _buildModeToggle(),
              const SizedBox(height: 20),
              _isLoginMode ? _buildLoginForm() : _buildRegisterForm(),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  // ── Branding header with actual logo ──
  Widget _buildBranding() {
    return Column(
      children: [
        Image.asset(
          'assets/logo.png',
          height: 72,
          fit: BoxFit.contain,
        ),
        const SizedBox(height: 8),
        const Text(
          '3 Boxes Jobs',
          style: TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.bold,
            color: _primaryColor,
            letterSpacing: -0.5,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          'AI-Powered Career Platform',
          style: TextStyle(
            fontSize: 13,
            color: Colors.grey.shade600,
            fontWeight: FontWeight.w400,
          ),
        ),
      ],
    );
  }

  // ── Hero image section ──
  Widget _buildHeroImage() {
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: Image.network(
        'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=600&h=250&fit=crop',
        height: 160,
        width: double.infinity,
        fit: BoxFit.cover,
        errorBuilder: (context, error, stackTrace) =>
            Container(
          height: 160,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [_primaryColor, _accentGreen],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(16),
          ),
          child: const Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.work_outline_rounded, color: Colors.white, size: 40),
                SizedBox(height: 8),
                Text('Find Your Dream Job', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ── Role tabs ──
  Widget _buildRoleTabs() {
    return Container(
      height: 48,
      decoration: BoxDecoration(
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(14),
      ),
      child: TabBar(
        controller: _tabController,
        indicator: BoxDecoration(
          color: _accentGreen,
          borderRadius: BorderRadius.circular(12),
          boxShadow: [
            BoxShadow(
              color: _accentGreen.withOpacity(0.3),
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        indicatorSize: TabBarIndicatorSize.tab,
        dividerColor: Colors.transparent,
        labelColor: Colors.white,
        unselectedLabelColor: Colors.grey.shade600,
        labelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
        unselectedLabelStyle:
            const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
        tabs: List.generate(
          3,
          (i) => Tab(
            height: 40,
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(_tabIcons[i], size: 16),
                const SizedBox(width: 6),
                Text(_tabLabels[i]),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ── Login / Register toggle ──
  Widget _buildModeToggle() {
    return Row(
      children: [
        _toggleChip('Login', _isLoginMode, () {
          if (!_isLoginMode) setState(() => _isLoginMode = true);
        }),
        const SizedBox(width: 12),
        _toggleChip('Register', !_isLoginMode, () {
          if (_isLoginMode) setState(() => _isLoginMode = false);
        }),
      ],
    );
  }

  Widget _toggleChip(String label, bool active, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        decoration: BoxDecoration(
          color: active ? _accentGreen : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: active ? _accentGreen : Colors.grey.shade300,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? Colors.white : Colors.grey.shade600,
            fontWeight: active ? FontWeight.w600 : FontWeight.w500,
            fontSize: 14,
          ),
        ),
      ),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // Login form
  // ─────────────────────────────────────────────────────────────────────
  Widget _buildLoginForm() {
    return Form(
      key: _loginFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildTextField(
            controller: _loginEmailCtrl,
            label: 'Email',
            hint: 'you@example.com',
            prefixIcon: Icons.email_outlined,
            keyboardType: TextInputType.emailAddress,
            validator: _validateEmail,
          ),
          const SizedBox(height: 16),
          _buildTextField(
            controller: _loginPasswordCtrl,
            label: 'Password',
            hint: 'Enter your password',
            prefixIcon: Icons.lock_outline,
            obscureText: _obscureLoginPassword,
            suffixIcon: IconButton(
              icon: Icon(
                _obscureLoginPassword
                    ? Icons.visibility_off_outlined
                    : Icons.visibility_outlined,
                color: Colors.grey.shade500,
                size: 20,
              ),
              onPressed: () => setState(
                  () => _obscureLoginPassword = !_obscureLoginPassword),
            ),
            validator: _validatePassword,
          ),
          const SizedBox(height: 12),
          _buildRememberMe(),
          const SizedBox(height: 24),
          _buildPrimaryButton(
            label: 'Sign In',
            onPressed: _isLoading ? null : _handleLogin,
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _isLoading ? null : _handleGoogleLogin,
                  icon: const Icon(Icons.language, size: 18),
                  label: const Text('Google', style: TextStyle(fontSize: 13)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _isLoading ? null : _handleBiometricLogin,
                  icon: const Icon(Icons.fingerprint, size: 18),
                  label: const Text('Biometric', style: TextStyle(fontSize: 13)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          _buildForgotPassword(),
        ],
      ),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // Register form
  // ─────────────────────────────────────────────────────────────────────
  Widget _buildRegisterForm() {
    return Form(
      key: _registerFormKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildTextField(
            controller: _regNameCtrl,
            label: 'Full Name',
            hint: 'John Doe',
            prefixIcon: Icons.person_outline,
            textCapitalization: TextCapitalization.words,
            validator: _validateName,
          ),
          const SizedBox(height: 16),
          _buildTextField(
            controller: _regEmailCtrl,
            label: 'Email',
            hint: 'you@example.com',
            prefixIcon: Icons.email_outlined,
            keyboardType: TextInputType.emailAddress,
            validator: _validateEmail,
          ),
          const SizedBox(height: 16),
          _buildTextField(
            controller: _regPasswordCtrl,
            label: 'Password',
            hint: 'At least 6 characters',
            prefixIcon: Icons.lock_outline,
            obscureText: _obscureRegPassword,
            suffixIcon: IconButton(
              icon: Icon(
                _obscureRegPassword
                    ? Icons.visibility_off_outlined
                    : Icons.visibility_outlined,
                color: Colors.grey.shade500,
                size: 20,
              ),
              onPressed: () =>
                  setState(() => _obscureRegPassword = !_obscureRegPassword),
            ),
            validator: _validatePassword,
          ),
          const SizedBox(height: 16),
          _buildTextField(
            controller: _regConfirmPasswordCtrl,
            label: 'Confirm Password',
            hint: 'Re-enter your password',
            prefixIcon: Icons.lock_outline,
            obscureText: _obscureRegConfirmPassword,
            suffixIcon: IconButton(
              icon: Icon(
                _obscureRegConfirmPassword
                    ? Icons.visibility_off_outlined
                    : Icons.visibility_outlined,
                color: Colors.grey.shade500,
                size: 20,
              ),
              onPressed: () => setState(() =>
                  _obscureRegConfirmPassword = !_obscureRegConfirmPassword),
            ),
            validator: _validateConfirmPassword,
          ),
          const SizedBox(height: 24),
          _buildPrimaryButton(
            label: 'Create Account',
            onPressed: _isLoading ? null : _handleRegister,
          ),
        ],
      ),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // Reusable widgets
  // ─────────────────────────────────────────────────────────────────────
  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required String hint,
    required IconData prefixIcon,
    TextInputType? keyboardType,
    bool obscureText = false,
    Widget? suffixIcon,
    TextCapitalization textCapitalization = TextCapitalization.none,
    String? Function(String?)? validator,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: _primaryColor,
          ),
        ),
        const SizedBox(height: 6),
        TextFormField(
          controller: controller,
          keyboardType: keyboardType,
          obscureText: obscureText,
          textCapitalization: textCapitalization,
          validator: validator,
          style: const TextStyle(fontSize: 15),
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: TextStyle(color: Colors.grey.shade400, fontSize: 14),
            prefixIcon: Icon(prefixIcon, size: 20, color: Colors.grey.shade500),
            suffixIcon: suffixIcon,
            filled: true,
            fillColor: Colors.grey.shade50,
            contentPadding:
                const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: Colors.grey.shade200),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: Colors.grey.shade200),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: const BorderSide(color: _accentGreen, width: 1.5),
            ),
            errorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: Colors.red.shade300),
            ),
            focusedErrorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(color: Colors.red.shade400, width: 1.5),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildRememberMe() {
    return Row(
      children: [
        SizedBox(
          width: 22,
          height: 22,
          child: Checkbox(
            value: _rememberMe,
            onChanged: (v) => setState(() => _rememberMe = v ?? false),
            activeColor: _accentGreen,
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(5)),
            side: BorderSide(color: Colors.grey.shade400),
          ),
        ),
        const SizedBox(width: 8),
        GestureDetector(
          onTap: () => setState(() => _rememberMe = !_rememberMe),
          child: Text(
            'Remember me',
            style: TextStyle(
              fontSize: 13,
              color: Colors.grey.shade700,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPrimaryButton({
    required String label,
    required VoidCallback? onPressed,
  }) {
    return SizedBox(
      height: 52,
      child: ElevatedButton(
        onPressed: onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: _accentGreen,
          foregroundColor: Colors.white,
          disabledBackgroundColor: _accentGreen.withOpacity(0.5),
          disabledForegroundColor: Colors.white70,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
        child: _isLoading
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(
                  strokeWidth: 2.5,
                  color: Colors.white,
                ),
              )
            : Text(
                label,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 0.3,
                ),
              ),
      ),
    );
  }

  // ── Google sign-in ─────────────────────────────────────────────────
  Future<void> _handleGoogleLogin() async {
    setState(() => _isLoading = true);
    try {
      final google = GoogleSignIn();
      final account = await google.signIn();
      if (account == null) return; // cancelled by the user
      final auth = await account.authentication;
      final idToken = auth.idToken;
      if (idToken == null || idToken.isEmpty) {
        _showError('Google did not return an identity token — try again.');
        return;
      }
      final result = await ApiService.googleLogin(idToken);
      if (!mounted) return;
      if (result['token'] != null) {
        _showSuccess('Welcome!');
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const MainNavigation()),
        );
      } else {
        final reason = (result['error'] ?? result['message'])?.toString();
        _showError(reason ?? 'Google sign-in failed.');
      }
    } catch (e) {
      _showError('Google sign-in failed. Please try again.');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  // ── Biometric unlock (for devices with a saved session) ───────────
  Future<void> _handleBiometricLogin() async {
    try {
      if (!ApiService.hasToken) {
        _showError('Log in with your password once — biometric unlock becomes available afterwards.');
        return;
      }
      final localAuth = LocalAuthentication();
      final supported = await localAuth.isDeviceSupported();
      if (!supported) {
        _showError('This device does not support biometric authentication.');
        return;
      }
      final ok = await localAuth.authenticate(
        localizedReason: 'Unlock 3 Boxes Jobs',
        options: const AuthenticationOptions(biometricOnly: false, stickyAuth: true),
      );
      if (!ok || !mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const MainNavigation()),
      );
    } catch (e) {
      _showError('Biometric authentication is not available right now.');
    }
  }

  // ── Two-factor authentication second step ─────────────────────────
  Future<void> _showOtpDialog(String tempToken) async {
    final otpCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Two-factor authentication'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Enter the 6-digit code from your authenticator app.'),
            const SizedBox(height: 12),
            TextField(
              controller: otpCtrl,
              keyboardType: TextInputType.number,
              autofocus: true,
              maxLength: 6,
              obscureText: true,
              decoration: const InputDecoration(hintText: '••••••', counterText: ''),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Verify')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _isLoading = true);
    try {
      final result = await ApiService.loginWithOtp(tempToken, otpCtrl.text.trim());
      if (!mounted) return;
      if (result['token'] != null) {
        await _saveCredentials();
        _showSuccess('Welcome back!');
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => const MainNavigation()),
        );
      } else {
        final reason = (result['error'] ?? result['message'])?.toString();
        _showError(reason ?? 'The code was not accepted.');
      }
    } catch (e) {
      if (mounted) _showError('Network error. Please check your connection.');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Widget _buildForgotPassword() {
    return Center(
      child: TextButton(
        onPressed: _showForgotPasswordDialog,
        child: Text(
          'Forgot Password?',
          style: TextStyle(
            color: Colors.grey.shade600,
            fontSize: 13,
            fontWeight: FontWeight.w500,
          ),
        ),
      ),
    );
  }

  // ── Forgot password: real reset-link flow ─────────────────────────
  Future<void> _showForgotPasswordDialog() async {
    final emailCtrl = TextEditingController(text: _loginEmailCtrl.text.trim());
    bool sending = false;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Reset your password'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('Enter your account e-mail and we will send you a reset link.'),
              const SizedBox(height: 12),
              TextField(
                controller: emailCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(hintText: 'you@example.com'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(
              onPressed: sending
                  ? null
                  : () async {
                      final email = emailCtrl.text.trim();
                      if (email.isEmpty || !email.contains('@')) {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          const SnackBar(content: Text('Enter a valid e-mail address')),
                        );
                        return;
                      }
                      setDialogState(() => sending = true);
                      try {
                        await ApiService.forgotPassword(email);
                        if (ctx.mounted) Navigator.pop(ctx);
                        _showSuccess('If the account exists, a reset link is on its way — check your inbox.');
                      } catch (_) {
                        setDialogState(() => sending = false);
                        _showError('Could not send the reset e-mail. Please try again.');
                      }
                    },
              child: Text(sending ? 'Sending…' : 'Send reset link'),
            ),
          ],
        ),
      ),
    );
  }
}
