import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'find_jobs_screen.dart';
import 'job_detail_screen.dart';
import 'applications_tracker_screen.dart';
import 'companies_screen.dart';
import 'notifications_screen.dart';

/// Kit home: "Hello {name}!" + search + categories tiles + Popular Jobs,
/// all driven by the live API (user name, job list).
class HomeScreen extends StatefulWidget {
  final String userName;
  final VoidCallback? onUnreadChanged;
  const HomeScreen({super.key, this.userName = '', this.onUnreadChanged});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> _jobs = [];
  bool _loading = true;
  String _name = '';
  String? _avatar;

  static const List<Map<String, dynamic>> _categories = [
    {'label': 'IT & Software', 'icon': Icons.computer_outlined},
    {'label': 'Finance', 'icon': Icons.account_balance_outlined},
    {'label': 'Design', 'icon': Icons.brush_outlined},
    {'label': 'Developer', 'icon': Icons.code_outlined},
    {'label': 'Marketing', 'icon': Icons.campaign_outlined},
    {'label': 'Sales', 'icon': Icons.support_agent_outlined},
    {'label': 'HR', 'icon': Icons.groups_outlined},
    {'label': 'Operations', 'icon': Icons.settings_outlined},
  ];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final me = await ApiService.restoreSession();
      if (mounted) {
        setState(() {
          _name = (me?['name'] as String?) ?? '';
          _avatar = (me?['avatar'] ?? me?['user']?['avatar'])?.toString();
          if (_avatar?.isEmpty ?? false) _avatar = null;
        });
      }
      final jobs = await ApiService.getJobs(queryParams: {'limit': '8'});
      if (mounted) setState(() { _jobs = jobs; _loading = false; });
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      body: RefreshIndicator(
        color: Kit.primary,
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          children: [
            // Blue greeting header (kit screen 004/017)
            Container(
              padding: EdgeInsets.fromLTRB(0, MediaQuery.of(context).padding.top + 8, 0, 18),
              child: Row(children: [
                if (_avatar != null)
                  KitAvatar(avatar: _avatar, name: _name, size: 44)
                else
                  Container(
                  width: 44, height: 44,
                  decoration: BoxDecoration(color: Kit.primary, borderRadius: BorderRadius.circular(14)),
                  child: const Icon(Icons.person_outline, color: Colors.white, size: 24),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Hello ${_name.split(' ').isEmpty ? '' : _name.split(' ')[0]}!', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: Kit.navy)),
                    const Text('Find your ideal job right now', style: Kit.small),
                  ]),
                ),
              ]),
            ),
            // Search → Find Jobs with the query
            GestureDetector(
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FindJobsScreen())),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                decoration: BoxDecoration(
                  color: Theme.of(context).cardTheme.color,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Kit.border),
                ),
                child: Row(children: [
                  Icon(Icons.search, size: 20, color: Kit.muted),
                  const SizedBox(width: 8),
                  Text('Search jobs, companies…', style: TextStyle(color: Kit.muted, fontSize: 14)),
                ]),
              ),
            ),
            const SizedBox(height: 16),
            // Quick actions (kit quick links row)
            Row(children: [
              _quickAction(context, Icons.article_outlined, 'Applications',
                  () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ApplicationsTrackerScreen()))),
              const SizedBox(width: 10),
              _quickAction(context, Icons.apartment_outlined, 'Companies',
                  () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CompaniesScreen()))),
              const SizedBox(width: 10),
              _quickAction(context, Icons.notifications_none, 'Alerts', () async {
                await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen()));
                widget.onUnreadChanged?.call();
              }),
            ]),
            const SizedBox(height: 18),
            const Text('Categories', style: Kit.h2),
            const SizedBox(height: 10),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _categories.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 0.86),
              itemBuilder: (context, i) {
                final c = _categories[i];
                return GestureDetector(
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => FindJobsScreen(initialSearch: c['label'] as String))),
                  child: Container(
                    decoration: BoxDecoration(
                      color: i == 0 ? Kit.primary : Theme.of(context).cardTheme.color,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: i == 0 ? Kit.primary : Kit.border),
                    ),
                    padding: const EdgeInsets.all(8),
                    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                      Icon(c['icon'] as IconData, size: 22, color: i == 0 ? Colors.white : Kit.primary),
                      const SizedBox(height: 6),
                      Text(c['label'] as String, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: i == 0 ? Colors.white : Kit.navy)),
                    ]),
                  ),
                );
              },
            ),
            const SizedBox(height: 18),
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              const Text('Popular Jobs', style: Kit.h2),
              GestureDetector(
                onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FindJobsScreen())),
                child: const Text('See all', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Kit.primary)),
              ),
            ]),
            const SizedBox(height: 10),
            if (_loading)
              const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator(color: Kit.primary)))
            else if (_jobs.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 30),
                child: KitEmpty(
                  icon: Icons.work_outline,
                  message: 'No jobs are live yet — check back soon, new roles land every day.',
                  buttonLabel: 'Browse Jobs',
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const FindJobsScreen())),
                ),
              )
            else
              ..._jobs.map((job) => KitJobCard(
                job: job as Map<String, dynamic>,
                onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => JobDetailScreen(job: Map<String, dynamic>.from(job)))),
              )),
          ],
        ),
      ),
    );
  }

  Widget _quickAction(BuildContext context, IconData icon, String label, VoidCallback onTap) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: Theme.of(context).cardTheme.color,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Kit.border),
          ),
          child: Column(children: [
            Icon(icon, size: 20, color: Kit.primary),
            const SizedBox(height: 6),
            Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Kit.navy)),
          ]),
        ),
      ),
    );
  }
}
