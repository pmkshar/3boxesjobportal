import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'find_jobs_screen.dart';
import 'job_detail_screen.dart';

/// Kit "Save Jobs" screen — the user's bookmarked postings, live from the API.
class SavedJobsScreen extends StatefulWidget {
  const SavedJobsScreen({super.key});
  @override
  State<SavedJobsScreen> createState() => _SavedJobsScreenState();
}

class _SavedJobsScreenState extends State<SavedJobsScreen> {
  List<dynamic> _jobs = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final jobs = await ApiService.getSavedJobs();
      if (mounted) setState(() { _jobs = jobs; _loading = false; });
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _remove(Map<String, dynamic> job) async {
    final id = (job['id'] ?? '').toString();
    setState(() => _jobs.removeWhere((j) => (j as Map)['id']?.toString() == id));
    await ApiService.unsaveJob(id);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Save Jobs')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Kit.primary))
          : _jobs.isEmpty
              ? KitEmpty(
                  icon: Icons.bookmark_border,
                  message: 'No saved jobs yet — tap the bookmark on any posting and it lands here.',
                  buttonLabel: 'Find Jobs',
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FindJobsScreen())),
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: _jobs.length,
                  itemBuilder: (context, i) {
                    final job = Map<String, dynamic>.from(_jobs[i] as Map);
                    return KitJobCard(
                      job: job,
                      saved: true,
                      onBookmark: () => _remove(job),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => JobDetailScreen(job: job))),
                    );
                  },
                ),
    );
  }
}
