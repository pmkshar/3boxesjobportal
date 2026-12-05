import 'dart:convert';

import 'package:flutter/material.dart';

/// Jobify kit design system — matches the owner's requirements screens
/// (blue header, rounded cards, tag chips, $/hour job cards, blue bottom nav).
class Kit {
  // ── Palette (from the requirements screens) ──
  static const Color primary = Color(0xFF3D5CF5);
  static const Color primaryDark = Color(0xFF2B43C8);
  static const Color navy = Color(0xFF191A26);
  static const Color text = Color(0xFF20222E);
  static const Color muted = Color(0xFF8A8F9E);
  static const Color bg = Color(0xFFF5F6FA);
  static const Color card = Colors.white;
  static const Color chipBg = Color(0xFFE8EDFF);
  static const Color green = Color(0xFF12B76A);
  static const Color orange = Color(0xFFF26405);
  static const Color yellow = Color(0xFFF7B731);
  static const Color red = Color(0xFFE5484D);
  static const Color border = Color(0xFFE7E9F0);

  static ThemeData theme(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    return ThemeData(
      fontFamily: 'Poppins',
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: primary,
        primary: primary,
        secondary: orange,
        brightness: brightness,
      ),
      scaffoldBackgroundColor: dark ? const Color(0xFF14151C) : bg,
      appBarTheme: AppBarTheme(
        backgroundColor: primary,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
        titleTextStyle: const TextStyle(fontFamily: 'Poppins', fontSize: 17, fontWeight: FontWeight.w600, color: Colors.white),
      ),
      cardTheme: CardTheme(
        color: dark ? const Color(0xFF1D1F29) : card,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: dark ? const Color(0xFF2A2D3A) : border)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: dark ? const Color(0xFF232634) : Colors.white,
        hintStyle: TextStyle(color: muted, fontSize: 14),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: dark ? const Color(0xFF333648) : border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: const BorderSide(color: primary, width: 1.4)),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primary,
          foregroundColor: Colors.white,
          minimumSize: const Size.fromHeight(48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontFamily: 'Poppins', fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ),
    );
  }

  // ── Shared styles ──
  static const h1 = TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: navy, height: 1.25);
  static const h2 = TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: navy);
  static const h3 = TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: navy);
  static const body = TextStyle(fontSize: 14, color: text, height: 1.45);
  static const small = TextStyle(fontSize: 12, color: muted);

  static Chip tagChip(String label, {Color? bg, Color? fg}) => Chip(
        label: Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg ?? primary)),
        backgroundColor: bg ?? chipBg,
        side: BorderSide.none,
        visualDensity: VisualDensity.compact,
        labelPadding: const EdgeInsets.symmetric(horizontal: 8),
      );

  static InputDecoration field(String hint, {IconData? icon, Widget? suffix, String? counterText}) => InputDecoration(
        hintText: hint,
        prefixIcon: icon != null ? Icon(icon, size: 18, color: muted) : null,
        suffixIcon: suffix,
        counterText: counterText,
      );
}

/// Big blue rounded header used across the kit screens (Notification, Setting,
/// Apply, Payment …). Shows a title and an optional back button.
class KitHeader extends StatelessWidget {
  final String title;
  final bool showBack;
  final Widget? trailing;
  const KitHeader({super.key, required this.title, this.showBack = true, this.trailing});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.fromLTRB(16, MediaQuery.of(context).padding.top + 10, 16, 18),
      decoration: const BoxDecoration(
        color: Kit.primary,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(0)),
      ),
      child: Row(
        children: [
          if (showBack)
            IconButton(
              onPressed: () => Navigator.of(context).maybePop(),
              icon: const Icon(Icons.arrow_back_ios_new, size: 18, color: Colors.white),
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(),
            ),
          const SizedBox(width: 8),
          Expanded(child: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Colors.white))),
          if (trailing != null) trailing!,
        ],
      ),
    );
  }
}

/// Job card from the kit: logo tile, title, company, tags row, salary + Apply.
class KitJobCard extends StatelessWidget {
  final Map<String, dynamic> job;
  final VoidCallback? onTap;
  final VoidCallback? onBookmark;
  final bool saved;
  const KitJobCard({super.key, required this.job, this.onTap, this.onBookmark, this.saved = false});

  String _s(dynamic v) => v == null ? '' : v.toString();
  String get title => _s(job['title']).isEmpty ? 'Untitled role' : _s(job['title']);
  String get company => _s((job['corporate'] as Map<String, dynamic>?)?['companyName']);
  String get location => _s(job['location']).isEmpty ? (job['isRemote'] == true ? 'Remote' : '—') : _s(job['location']);
  String get salary {
    final min = job['salaryMin'];
    final max = job['salaryMax'];
    final cur = _s(job['salaryCurrency']).isEmpty ? '₹' : _s(job['salaryCurrency']);
    if (min != null && max != null) return '$cur$min–$max';
    if (min != null) return '$cur$min';
    if (max != null) return '$cur$max';
    return 'Salary not disclosed';
  }

  List<String> get tags {
    final t = <String>[];
    if (job['isRemote'] == true) t.add('Remote');
    final jt = _s(job['jobType']).replaceAll('-', ' ');
    if (jt.isNotEmpty && jt != 'null') t.add(jt);
    if (t.isEmpty) t.add('Full time');
    return t;
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFF2A2D3A) : Kit.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 40, height: 40,
                  decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(10)),
                  alignment: Alignment.center,
                  child: Text(
                    company.isEmpty ? 'JB' : company.substring(0, 2).toUpperCase(),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Kit.primary),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: Kit.navy)),
                    const SizedBox(height: 2),
                    Text([company.isEmpty ? 'Hiring now' : company, location].join(' · '),
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: Kit.small),
                  ]),
                ),
                if (onBookmark != null)
                  IconButton(
                    onPressed: onBookmark,
                    visualDensity: VisualDensity.compact,
                    icon: Icon(saved ? Icons.bookmark : Icons.bookmark_border,
                        size: 20, color: saved ? Kit.primary : Kit.muted),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                ...tags.map((t) => Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Kit.tagChip(t),
                )),
                const Spacer(),
                Text(salary, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: Kit.primary)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Kit list row used on Setting / menu screens: icon tile, label, control.
class KitListRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final Widget? control;
  final VoidCallback? onTap;
  const KitListRow({super.key, required this.icon, required this.label, this.control, this.onTap});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: dark ? const Color(0xFF2A2D3A) : Kit.border),
        ),
        child: Row(
          children: [
            Icon(icon, size: 20, color: Kit.primary),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Kit.navy))),
            control ?? const Icon(Icons.chevron_right, size: 18, color: Kit.muted),
          ],
        ),
      ),
    );
  }
}

/// Kit empty state (illustration circle, message, optional button).
class KitEmpty extends StatelessWidget {
  final IconData icon;
  final String message;
  final String? buttonLabel;
  final VoidCallback? onPressed;
  const KitEmpty({super.key, required this.icon, required this.message, this.buttonLabel, this.onPressed});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Container(
          width: 96, height: 96,
          decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(28)),
          child: Icon(icon, size: 42, color: Kit.primary),
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 40),
          child: Text(message, textAlign: TextAlign.center, style: Kit.body),
        ),
        if (buttonLabel != null) ...[
          const SizedBox(height: 16),
          SizedBox(width: 180, child: ElevatedButton(onPressed: onPressed, child: Text(buttonLabel!))),
        ],
      ]),
    );
  }
}

/// Global dark-mode switch the Setting screen toggles.
final ValueNotifier<ThemeMode> kitThemeMode = ValueNotifier<ThemeMode>(ThemeMode.light);

/// The 3 Boxes logo from assets, with a safe fallback if the asset is missing.
class KitLogo extends StatelessWidget {
  final double size;
  final bool rounded;
  const KitLogo({super.key, this.size = 44, this.rounded = true});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(size * 0.28),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.08), blurRadius: 8, offset: const Offset(0, 2))],
      ),
      padding: EdgeInsets.all(size * 0.08),
      child: Image.asset(
        'assets/logo.png',
        fit: BoxFit.contain,
        errorBuilder: (_, __, ___) => Icon(Icons.workspaces_filled, size: size * 0.62, color: Kit.primary),
      ),
    );
  }
}

/// "or continue with" social row: Google sign-in + biometric unlock.
class KitSocialRow extends StatelessWidget {
  final VoidCallback? onGoogle;
  final VoidCallback? onBiometric;
  const KitSocialRow({super.key, this.onGoogle, this.onBiometric});

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Row(children: [
        const Expanded(child: Divider(color: Kit.border)),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Text('or continue with', style: Kit.small),
        ),
        const Expanded(child: Divider(color: Kit.border)),
      ]),
      const SizedBox(height: 14),
      Row(children: [
        Expanded(
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: Kit.navy,
              side: const BorderSide(color: Kit.border),
              backgroundColor: Colors.white,
              minimumSize: const Size.fromHeight(46),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            onPressed: onGoogle,
            icon: const Icon(Icons.g_mobiledata, size: 26, color: Color(0xFFDB4437)),
            label: const Text('Google', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
          ),
        ),
        if (onBiometric != null) ...[
          const SizedBox(width: 10),
          Container(
            width: 46, height: 46,
            decoration: BoxDecoration(
              color: Kit.chipBg,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Kit.border),
            ),
            child: IconButton(
              onPressed: onBiometric,
              icon: const Icon(Icons.fingerprint, size: 24, color: Kit.primary),
            ),
          ),
        ],
      ]),
    ]);
  }
}

/// User avatar: renders a data-URI or URL photo when available, otherwise the
/// user's initial on a kit-blue circle.
class KitAvatar extends StatelessWidget {
  final String? avatar;
  final String name;
  final double size;
  const KitAvatar({super.key, this.avatar, this.name = '', this.size = 54});

  @override
  Widget build(BuildContext context) {
    final initial = name.isEmpty ? 'U' : name.substring(0, 1).toUpperCase();
    Widget? image;
    final source = avatar ?? '';
    if (source.startsWith('data:image')) {
      try {
        final b64 = source.split(',').last;
        image = Image.memory(
          base64Decode(b64),
          width: size, height: size, fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => const SizedBox.shrink(),
        );
      } catch (_) {}
    } else if (source.startsWith('http')) {
      image = Image.network(
        source,
        width: size, height: size, fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => const SizedBox.shrink(),
      );
    }
    return Container(
      width: size, height: size,
      decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
      clipBehavior: Clip.antiAlias,
      alignment: Alignment.center,
      child: image != null
          ? image
          : Text(initial, style: TextStyle(fontSize: size * 0.37, fontWeight: FontWeight.w800, color: Kit.primary)),
    );
  }
}
