import 'dart:convert';

import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'upload_resume_screen.dart';

/// Kit "Create your resume" — a real multi-step CV builder that saves to the
/// web app: personal details → summary → experience → education → skills.
/// Every step syncs to the same Resume records shown in "Update your resume".
class ResumeBuilderScreen extends StatefulWidget {
  final String? template;
  const ResumeBuilderScreen({super.key, this.template});
  @override
  State<ResumeBuilderScreen> createState() => _ResumeBuilderScreenState();
}

class _Entry {
  final roleCtrl = TextEditingController();
  final orgCtrl = TextEditingController();
  final startCtrl = TextEditingController();
  final endCtrl = TextEditingController();
  final descCtrl = TextEditingController();

  Map<String, dynamic> toMap() => {
        'role': roleCtrl.text.trim(),
        'company': orgCtrl.text.trim(),
        'degree': orgCtrl.text.trim(),
        'school': roleCtrl.text.trim(),
        'startDate': startCtrl.text.trim(),
        'endDate': endCtrl.text.trim(),
        'description': descCtrl.text.trim(),
      };
}

class _ResumeBuilderScreenState extends State<ResumeBuilderScreen> {
  int _step = 0;
  bool _saving = false;

  final _nameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _summaryCtrl = TextEditingController();
  final _titleCtrl = TextEditingController();
  final _skillCtrl = TextEditingController();
  final List<_Entry> _experience = [];
  final List<_Entry> _education = [];
  final List<String> _skills = [];

  static const _steps = ['About you', 'Summary', 'Experience', 'Education', 'Skills'];
  static const _suggestedSkills = [
    'Communication', 'Teamwork', 'Problem solving', 'Microsoft Excel',
    'Customer service', 'Project management', 'Data analysis', 'Time management',
  ];

  @override
  void initState() {
    super.initState();
    _prefill();
  }

  Future<void> _prefill() async {
    final me = await ApiService.restoreSession();
    if (!mounted || me == null) return;
    setState(() {
      _nameCtrl.text = (me['name'] ?? me['user']?['name'] ?? '').toString();
      _emailCtrl.text = (me['email'] ?? me['user']?['email'] ?? '').toString();
      _phoneCtrl.text = (me['phone'] ?? me['user']?['phone'] ?? '').toString();
      _locationCtrl.text = (me['location'] ?? me['user']?['location'] ?? '').toString();
    });
  }

  void _addEntry(List<_Entry> list) => setState(() => list.add(_Entry()));

  void _addSkill(String skill) {
    final trimmed = skill.trim();
    if (trimmed.isEmpty) return;
    setState(() {
      if (!_skills.contains(trimmed)) _skills.add(trimmed);
      _skillCtrl.clear();
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final body = {
        'title': _titleCtrl.text.trim().isNotEmpty
            ? _titleCtrl.text.trim()
            : (_nameCtrl.text.trim().isNotEmpty ? '${_nameCtrl.text.trim()} — resume' : 'My resume'),
        'summary': _summaryCtrl.text.trim(),
        'experience': jsonEncode(_experience.map((e) => e.toMap()).toList()),
        'education': jsonEncode(_education.map((e) => e.toMap()).toList()),
        'skills': jsonEncode(_skills),
        'parsedData': jsonEncode({
          'name': _nameCtrl.text.trim(),
          'email': _emailCtrl.text.trim(),
          'phone': _phoneCtrl.text.trim(),
          'location': _locationCtrl.text.trim(),
        }),
        'template': 'professional',
        'isDefault': false,
      };
      final response = await ApiService.createResume(body);
      if (!mounted) return;
      if (response['error'] == null) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => Dialog(
            backgroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 56, height: 56,
                  decoration: BoxDecoration(color: Kit.green.withOpacity(0.12), borderRadius: BorderRadius.circular(16)),
                  child: const Icon(Icons.check_rounded, color: Kit.green, size: 30),
                ),
                const SizedBox(height: 14),
                const Text('Resume saved!', style: Kit.h2, textAlign: TextAlign.center),
                const SizedBox(height: 6),
                const Text('It is now on your profile — recruiters and applications can use it right away.',
                    style: Kit.small, textAlign: TextAlign.center),
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const UploadResumeScreen()));
                    },
                    child: const Text('See my resumes'),
                  ),
                ),
              ]),
            ),
          ),
        );
      } else {
        _snack((response['error'] ?? 'Could not save — try again').toString());
      }
    } catch (e) {
      _snack('Could not save — check your connection and try again');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _snack(String message, [Color color = Kit.red]) {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message), backgroundColor: color,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  bool get _stepValid {
    switch (_step) {
      case 0:
        return _nameCtrl.text.trim().isNotEmpty && _emailCtrl.text.trim().isNotEmpty;
      default:
        return true;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Create your resume')),
      body: Column(children: [
        // Kit step indicator
        Container(
          color: Theme.of(context).cardTheme.color,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(children: List.generate(_steps.length, (i) {
            final done = i < _step;
            final active = i == _step;
            return Expanded(
              child: Column(children: [
                Row(children: [
                  Container(
                    width: 26, height: 26,
                    decoration: BoxDecoration(
                      color: done || active ? Kit.primary : Kit.chipBg,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    alignment: Alignment.center,
                    child: done
                        ? const Icon(Icons.check, size: 15, color: Colors.white)
                        : Text('${i + 1}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? Colors.white : Kit.muted)),
                  ),
                  if (i < _steps.length - 1)
                    Expanded(child: Container(height: 2, color: done ? Kit.primary : Kit.border)),
                ]),
                const SizedBox(height: 6),
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(_steps[i],
                      style: TextStyle(fontSize: 10, fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                          color: active ? Kit.primary : Kit.muted)),
                ),
              ]),
            );
          })),
        ),
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _buildStep(),
              const SizedBox(height: 24),
              Row(children: [
                if (_step > 0)
                  Expanded(
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Kit.navy,
                        side: const BorderSide(color: Kit.border),
                        minimumSize: const Size.fromHeight(48),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: () => setState(() => _step -= 1),
                      child: const Text('Back'),
                    ),
                  ),
                if (_step > 0) const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    onPressed: !_stepValid || _saving
                        ? null
                        : () {
                            if (_step < _steps.length - 1) {
                              setState(() => _step += 1);
                            } else {
                              _save();
                            }
                          },
                    child: _saving
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                        : Text(_step == _steps.length - 1 ? 'Save resume' : 'Continue'),
                  ),
                ),
              ]),
              const SizedBox(height: 20),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _buildStep() {
    switch (_step) {
      case 0:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Resume title', style: Kit.h3),
          const SizedBox(height: 8),
          TextField(controller: _titleCtrl, decoration: Kit.field('e.g. Marketing resume 2026', icon: Icons.badge_outlined)),
          const SizedBox(height: 18),
          const Text('Personal details', style: Kit.h3),
          const SizedBox(height: 8),
          TextField(controller: _nameCtrl, decoration: Kit.field('Full name', icon: Icons.person_outline)),
          const SizedBox(height: 12),
          TextField(controller: _emailCtrl, keyboardType: TextInputType.emailAddress, decoration: Kit.field('Email address', icon: Icons.mail_outline)),
          const SizedBox(height: 12),
          TextField(controller: _phoneCtrl, keyboardType: TextInputType.phone, decoration: Kit.field('Phone number', icon: Icons.phone_outlined)),
          const SizedBox(height: 12),
          TextField(controller: _locationCtrl, decoration: Kit.field('Location', icon: Icons.location_on_outlined)),
        ]);
      case 1:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Professional summary', style: Kit.h3),
          const SizedBox(height: 8),
          Text('Two or three lines that sum up who you are, your strongest skills and what you are looking for.', style: Kit.small),
          const SizedBox(height: 12),
          TextField(
            controller: _summaryCtrl,
            maxLines: 7,
            decoration: Kit.field('Write your summary here…').copyWith(
              alignLabelWithHint: true,
              contentPadding: const EdgeInsets.all(14),
            ),
          ),
        ]);
      case 2:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            const Text('Work experience', style: Kit.h3),
            IconButton(onPressed: () => _addEntry(_experience), icon: const Icon(Icons.add_circle, color: Kit.primary)),
          ]),
          if (_experience.isEmpty)
            const KitEmpty(icon: Icons.work_outline, message: 'Add the roles you want recruiters to see — most recent first.'),
          ..._experience.asMap().entries.map((e) => _entryCard(e.value, e.key, _experience, ['Job title', 'Company', 'Start (e.g. Jan 2022)', 'End (or Present)'])),
        ]);
      case 3:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            const Text('Education', style: Kit.h3),
            IconButton(onPressed: () => _addEntry(_education), icon: const Icon(Icons.add_circle, color: Kit.primary)),
          ]),
          if (_education.isEmpty)
            const KitEmpty(icon: Icons.school_outlined, message: 'Add your degrees, diplomas or relevant training.'),
          ..._education.asMap().entries.map((e) => _entryCard(e.value, e.key, _education, ['School / university', 'Qualification', 'Start year', 'End year'])),
        ]);
      default:
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Skills', style: Kit.h3),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: TextField(controller: _skillCtrl, onSubmitted: _addSkill, decoration: Kit.field('Type a skill…', icon: Icons.star_outline))),
            const SizedBox(width: 10),
            SizedBox(
              width: 48, height: 48,
              child: ElevatedButton(onPressed: () => _addSkill(_skillCtrl.text), child: const Icon(Icons.add, size: 22)),
            ),
          ]),
          const SizedBox(height: 10),
          const Text('Suggestions', style: Kit.small),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: _suggestedSkills
              .map((s) => GestureDetector(
                    onTap: () => _addSkill(s),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      decoration: BoxDecoration(
                        color: _skills.contains(s) ? Kit.primary : Kit.chipBg,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text('+ $s', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600,
                          color: _skills.contains(s) ? Colors.white : Kit.primary)),
                    ),
                  ))
              .toList()),
          if (_skills.isNotEmpty) ...[
            const SizedBox(height: 14),
            const Text('Your skills', style: Kit.small),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: _skills
                .map((s) => Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                      decoration: BoxDecoration(color: Kit.primary, borderRadius: BorderRadius.circular(20)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(s, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Colors.white)),
                        const SizedBox(width: 6),
                        GestureDetector(
                          onTap: () => setState(() => _skills.remove(s)),
                          child: const Icon(Icons.close, size: 13, color: Colors.white70),
                        ),
                      ]),
                    ))
                .toList()),
          ],
        ]);
    }
  }

  Widget _entryCard(_Entry entry, int index, List<_Entry> list, List<String> hints) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).cardTheme.color,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Kit.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text('Entry ${index + 1}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Kit.primary)),
          GestureDetector(
            onTap: () => setState(() => list.removeAt(index)),
            child: const Icon(Icons.delete_outline, size: 18, color: Kit.red),
          ),
        ]),
        const SizedBox(height: 10),
        TextField(controller: entry.roleCtrl, decoration: Kit.field(hints[0])),
        const SizedBox(height: 10),
        TextField(controller: entry.orgCtrl, decoration: Kit.field(hints[1])),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(controller: entry.startCtrl, decoration: Kit.field(hints[2]))),
          const SizedBox(width: 10),
          Expanded(child: TextField(controller: entry.endCtrl, decoration: Kit.field(hints[3]))),
        ]),
        const SizedBox(height: 10),
        TextField(controller: entry.descCtrl, maxLines: 3, decoration: Kit.field('Short description (optional)').copyWith(contentPadding: const EdgeInsets.all(12))),
      ]),
    );
  }
}
