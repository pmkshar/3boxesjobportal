import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit job detail: blue header with the posting summary card (salary, type,
/// experience, location, openings), description, key responsibilities and
/// qualifications — everything read from the live job record.
class JobDetailScreen extends StatefulWidget {
  final Map<String, dynamic> job;
  const JobDetailScreen({super.key, required this.job});
  @override
  State<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends State<JobDetailScreen> {
  bool _applying = false;
  bool _saved = false;
  String? _applyMessage;

  String _s(dynamic v) => v == null ? '' : v.toString();

  String get _title => _s(widget.job['title']).isEmpty ? 'Untitled role' : _s(widget.job['title']);
  String get _company => _s((widget.job['corporate'] as Map<String, dynamic>?)?['companyName']);
  String get _location => _s(widget.job['location']).isEmpty
      ? (widget.job['isRemote'] == true ? 'Remote' : 'India') : _s(widget.job['location']);
  String get _salary {
    final min = widget.job['salaryMin']; final max = widget.job['salaryMax'];
    final cur = _s(widget.job['salaryCurrency']).isEmpty ? '₹' : _s(widget.job['salaryCurrency']);
    if (min != null && max != null) return '$cur$min – $cur$max';
    if (min != null) return '$cur$min onwards';
    if (max != null) return 'Up to $cur$max';
    return 'Salary not disclosed';
  }

  List<String> get _responsibilities {
    final raw = _s(widget.job['responsibilities']);
    if (raw.isEmpty) return [];
    return raw.split(RegExp(r'\n|;|•')).map((l) => l.trim()).where((l) => l.isNotEmpty).take(10).toList();
  }

  List<String> get _qualifications {
    final raw = _s(widget.job['requirements']);
    if (raw.isEmpty) return [];
    return raw.split(RegExp(r'\n|;')).map((l) => l.trim()).where((l) => l.isNotEmpty).take(10).toList();
  }

  List<String> get _skills {
    final raw = _s(widget.job['skills']);
    if (raw.isEmpty) return [];
    return raw.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).take(8).toList();
  }

  @override
  void initState() {
    super.initState();
    _checkSaved();
  }

  Future<void> _checkSaved() async {
    try {
      final saved = await ApiService.getSavedJobs();
      final id = _s(widget.job['id']);
      if (mounted && saved.any((s) => _s(s['id']) == id)) setState(() => _saved = true);
    } catch (_) {}
  }

  Future<void> _apply() async {
    setState(() => _applying = true);
    try {
      final result = await ApiService.applyToJob(_s(widget.job['id']));
      if (!mounted) return;
      if (result['error'] != null) {
        setState(() => _applyMessage = result['error'].toString());
      } else if (result['application'] != null || result['success'] == true) {
        setState(() => _applyMessage = 'Application submitted! The recruiter can see your profile now.');
      } else {
        setState(() => _applyMessage = (result['message'] ?? 'Application processed.').toString());
      }
    } catch (e) {
      if (mounted) setState(() => _applyMessage = 'Network error — please try again.');
    } finally {
      if (mounted) setState(() => _applying = false);
    }
  }

  Future<void> _toggleSave() async {
    final id = _s(widget.job['id']);
    if (id.isEmpty) return;
    final wasSaved = _saved;
    setState(() => _saved = !_saved);
    try {
      if (wasSaved) { await ApiService.unsaveJob(id); } else { await ApiService.saveJob(id); }
    } catch (_) {
      if (mounted) setState(() => _saved = wasSaved);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(kToolbarHeight),
        child: KitHeader(title: 'Job Details', showBack: true, trailing: IconButton(
          onPressed: _toggleSave,
          icon: Icon(_saved ? Icons.bookmark : Icons.bookmark_border, size: 20, color: Colors.white),
        )),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // Company + title card (kit style)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Kit.border),
            ),
            child: Row(children: [
              Container(
                width: 52, height: 52,
                decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(14)),
                alignment: Alignment.center,
                child: Text(_company.isEmpty ? 'JB' : _company.substring(0, 2).toUpperCase(),
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Kit.primary)),
              ),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(_title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Kit.navy)),
                const SizedBox(height: 3),
                Text('$_company · $_location', style: Kit.small),
              ])),
            ]),
          ),
          const SizedBox(height: 14),
          // Job summary grid (kit "Job Summary")
          const Text('Job Summary', style: Kit.h2),
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Theme.of(context).cardTheme.color,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Kit.border),
            ),
            child: Column(children: [
              _summaryRow(Icons.payments_outlined, 'Salary', _salary),
              _summaryRow(Icons.schedule_outlined, 'Job Type',
                  _s(widget.job['jobType']).replaceAll('-', ' ').isEmpty ? 'Full time' : _s(widget.job['jobType']).replaceAll('-', ' ')),
              _summaryRow(Icons.trending_up_outlined, 'Experience',
                  widget.job['experienceMin'] != null ? '${widget.job['experienceMin']}+ years' : 'Any experience'),
              _summaryRow(Icons.location_on_outlined, 'Location', _location),
              if (widget.job['openings'] != null && (widget.job['openings'] as num) > 0)
                _summaryRow(Icons.badge_outlined, 'Openings', '${widget.job['openings']}'),
            ]),
          ),
          if (_skills.isNotEmpty) ...[
            const SizedBox(height: 14),
            const Text('Skills', style: Kit.h2),
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 8, children: _skills.map((s) => Kit.tagChip(s)).toList()),
          ],
          const SizedBox(height: 14),
          const Text('Description', style: Kit.h2),
          const SizedBox(height: 10),
          Text(
            (_s(widget.job['description']).isEmpty)
                ? 'The full description for this role is on the original posting — apply and the recruiter will share the details.'
                : _s(widget.job['description']),
            style: Kit.body,
          ),
          if (_responsibilities.isNotEmpty) ...[
            const SizedBox(height: 16),
            const Text('Key Responsibilities', style: Kit.h2),
            const SizedBox(height: 8),
            ..._responsibilities.map((r) => Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Padding(padding: EdgeInsets.only(top: 6), child: Icon(Icons.circle, size: 6, color: Kit.primary)),
                const SizedBox(width: 8),
                Expanded(child: Text(r, style: Kit.body)),
              ]),
            )),
          ],
          if (_qualifications.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text('Qualifications', style: Kit.h2),
            const SizedBox(height: 8),
            ..._qualifications.map((q) => Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Padding(padding: EdgeInsets.only(top: 6), child: Icon(Icons.circle, size: 6, color: Kit.green)),
                const SizedBox(width: 8),
                Expanded(child: Text(q, style: Kit.body)),
              ]),
            )),
          ],
          if (_applyMessage != null) ...[
            const SizedBox(height: 14),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: _applyMessage!.contains('submitted') ? const Color(0xFFE9F9F0) : Kit.chipBg,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(_applyMessage!, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Kit.navy)),
            ),
          ],
          const SizedBox(height: 18),
        ]),
      ),
      bottomNavigationBar: Container(
        padding: EdgeInsets.fromLTRB(16, 12, 16, MediaQuery.of(context).padding.bottom + 12),
        decoration: BoxDecoration(
          color: Theme.of(context).cardTheme.color,
          border: const Border(top: BorderSide(color: Kit.border)),
        ),
        child: SizedBox(
          width: double.infinity, height: 50,
          child: ElevatedButton(
            onPressed: _applying ? null : _apply,
            child: _applying
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.4))
                : const Text('Apply Now'),
          ),
        ),
      ),
    );
  }

  Widget _summaryRow(IconData icon, String label, String value) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(children: [
        Icon(icon, size: 18, color: Kit.primary),
        const SizedBox(width: 10),
        Text(label, style: const TextStyle(fontSize: 13, color: Kit.muted)),
        const Spacer(),
        Flexible(child: Text(value, textAlign: TextAlign.right,
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Kit.navy), overflow: TextOverflow.ellipsis)),
      ]),
    );
  }
}
