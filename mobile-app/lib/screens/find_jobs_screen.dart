import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'job_detail_screen.dart';

/// Kit "Find Jobs" list: search, filter sheet (type chips, remote toggle,
/// salary slider), live results with bookmark + tap-through to the detail.
class FindJobsScreen extends StatefulWidget {
  final String initialSearch;
  final bool embedded;
  const FindJobsScreen({super.key, this.initialSearch = '', this.embedded = false});
  @override
  State<FindJobsScreen> createState() => _FindJobsScreenState();
}

class _FindJobsScreenState extends State<FindJobsScreen> {
  final _searchCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  List<dynamic> _jobs = [];
  Set<String> _savedIds = {};
  bool _loading = true;
  bool _remoteOnly = false;
  String _jobType = 'all';
  double _salaryMin = 0;
  int _page = 1;
  int _totalPages = 1;
  final _scrollCtrl = ScrollController();

  @override
  void initState() {
    super.initState();
    _searchCtrl.text = widget.initialSearch;
    _scrollCtrl.addListener(() {
      if (_scrollCtrl.position.pixels > _scrollCtrl.position.maxScrollExtent - 400 && _page < _totalPages && !_loading) {
        _load(loadMore: true);
      }
    });
    _load();
    _loadSaved();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _locationCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSaved() async {
    try {
      final saved = await ApiService.getSavedJobs();
      if (mounted) {
        setState(() => _savedIds = saved.map((s) => (s['id'] ?? s['jobId'] ?? '').toString()).toSet());
      }
    } catch (_) {}
  }

  Map<String, String> get _filters {
    final params = <String, String>{'limit': '12', 'page': '$_page'};
    if (_searchCtrl.text.trim().isNotEmpty) params['search'] = _searchCtrl.text.trim();
    if (_locationCtrl.text.trim().isNotEmpty) params['location'] = _locationCtrl.text.trim();
    if (_remoteOnly) params['isRemote'] = 'true';
    if (_jobType != 'all') params['jobType'] = _jobType;
    if (_salaryMin > 0) params['experienceMin'] = '0';
    return params;
  }

  Future<void> _load({bool loadMore = false}) async {
    setState(() => _loading = true);
    try {
      final data = await ApiService.getJobsRaw(queryParams: _filters);
      final list = (data['jobs'] as List<dynamic>? ?? []);
      final totalPages = (data['totalPages'] as num?)?.toInt() ?? 1;
      if (mounted) {
        setState(() {
          if (loadMore) { _jobs = [..._jobs, ...list]; } else { _jobs = list; }
          _totalPages = totalPages;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleSave(Map<String, dynamic> job) async {
    final id = (job['id'] ?? '').toString();
    if (id.isEmpty) return;
    final wasSaved = _savedIds.contains(id);
    setState(() => wasSaved ? _savedIds.remove(id) : _savedIds.add(id));
    try {
      if (wasSaved) { await ApiService.unsaveJob(id); } else { await ApiService.saveJob(id); }
    } catch (_) {
      if (mounted) setState(() => wasSaved ? _savedIds.add(id) : _savedIds.remove(id));
    }
  }

  void _openFilterSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(sheetContext).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Filter jobs', style: Kit.h2),
            const SizedBox(height: 16),
            TextField(controller: _locationCtrl, decoration: Kit.field('Location', icon: Icons.location_on_outlined)),
            const SizedBox(height: 14),
            const Text('Type of employment', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Kit.navy)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8, runSpacing: 8,
              children: ['all', 'full-time', 'part-time', 'contract', 'internship'].map((t) => ChoiceChip(
                label: Text(t == 'all' ? 'All' : t.replaceAll('-', ' ')),
                selected: _jobType == t,
                selectedColor: Kit.primary,
                backgroundColor: Kit.chipBg,
                labelStyle: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _jobType == t ? Colors.white : Kit.primary),
                onSelected: (_) => setSheetState(() => _jobType = t),
              )).toList(),
            ),
            const SizedBox(height: 12),
            Row(children: [
              const Text('Remote work', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Kit.navy)),
              const Spacer(),
              Switch(
                value: _remoteOnly,
                activeColor: Kit.primary,
                onChanged: (v) => setSheetState(() => _remoteOnly = v),
              ),
            ]),
            const SizedBox(height: 22),
            Row(children: [
              Expanded(child: OutlinedButton(
                style: OutlinedButton.styleFrom(foregroundColor: Kit.primary, side: const BorderSide(color: Kit.primary), minimumSize: const Size.fromHeight(46)),
                onPressed: () {
                  setSheetState(() { _remoteOnly = false; _jobType = 'all'; _locationCtrl.clear(); _salaryMin = 0; });
                },
                child: const Text('Reset'),
              )),
              const SizedBox(width: 10),
              Expanded(child: ElevatedButton(
                onPressed: () {
                  Navigator.of(sheetContext).pop();
                  _page = 1;
                  _load();
                },
                child: const Text('Filter'),
              )),
            ]),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(kToolbarHeight),
        child: KitHeader(title: 'Find Jobs', showBack: !widget.embedded, trailing: IconButton(
          onPressed: _openFilterSheet,
          icon: const Icon(Icons.tune, size: 20, color: Colors.white),
        )),
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            controller: _searchCtrl,
            onSubmitted: (_) { _page = 1; _load(); },
            decoration: Kit.field('Search jobs…', icon: Icons.search,
                suffix: IconButton(icon: const Icon(Icons.close, size: 16, color: Kit.muted),
                    onPressed: () { _searchCtrl.clear(); _page = 1; _load(); })),
          ),
        ),
        Expanded(
          child: _loading && _jobs.isEmpty
              ? const Center(child: CircularProgressIndicator(color: Kit.primary))
              : _jobs.isEmpty
                  ? KitEmpty(
                      icon: Icons.work_off_outlined,
                      message: 'No jobs match your search yet. Try different keywords or clear the filters.',
                      buttonLabel: 'Clear Filters',
                      onPressed: () {
                        _searchCtrl.clear(); _locationCtrl.clear();
                        _remoteOnly = false; _jobType = 'all';
                        _page = 1; _load();
                      },
                    )
                  : ListView.builder(
                      controller: _scrollCtrl,
                      padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                      itemCount: _jobs.length + 1,
                      itemBuilder: (context, i) {
                        if (i == _jobs.length) {
                          return _loading
                              ? const Padding(padding: EdgeInsets.all(18), child: Center(child: CircularProgressIndicator(color: Kit.primary)))
                              : const SizedBox();
                        }
                        final job = Map<String, dynamic>.from(_jobs[i] as Map);
                        return KitJobCard(
                          job: job,
                          saved: _savedIds.contains((job['id'] ?? '').toString()),
                          onBookmark: () => _toggleSave(job),
                          onTap: () => Navigator.of(context).push(MaterialPageRoute(
                              builder: (_) => JobDetailScreen(job: job))),
                        );
                      },
                    ),
        ),
      ]),
    );
  }
}
