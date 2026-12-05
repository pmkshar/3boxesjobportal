import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';
import 'find_jobs_screen.dart';

/// Kit "All Companies" screen — companies derived live from the job feed
/// (grouped by employer), tapping a company searches its openings.
class CompaniesScreen extends StatefulWidget {
  const CompaniesScreen({super.key});
  @override
  State<CompaniesScreen> createState() => _CompaniesScreenState();
}

class _CompaniesScreenState extends State<CompaniesScreen> {
  List<Map<String, dynamic>> _companies = [];
  bool _loading = true;
  String _search = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final jobs = await ApiService.getJobs(queryParams: {'limit': '100'});
      final byCompany = <String, Map<String, dynamic>>{};
      for (final raw in jobs) {
        final job = raw as Map;
        final corp = job['corporate'] as Map?;
        final name = (corp?['companyName'] ?? '').toString().trim();
        if (name.isEmpty || name == 'null') continue;
        final entry = byCompany.putIfAbsent(name, () => {
          'name': name,
          'industry': (corp?['industry'] ?? '').toString(),
          'location': (corp?['location'] ?? '').toString(),
          'openings': 0,
        });
        entry['openings'] = (entry['openings'] as int) + 1;
      }
      final list = byCompany.values.toList()
        ..sort((a, b) => (b['openings'] as int).compareTo(a['openings'] as int));
      if (mounted) setState(() { _companies = list; _loading = false; });
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _search.isEmpty
        ? _companies
        : _companies.where((c) => (c['name'] as String).toLowerCase().contains(_search.toLowerCase())).toList();
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Companies')),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Kit.primary))
          : Column(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: TextField(
                  onChanged: (v) => setState(() => _search = v),
                  decoration: Kit.field('Search companies…', icon: Icons.search),
                ),
              ),
              Expanded(
                child: filtered.isEmpty
                    ? KitEmpty(icon: Icons.apartment_outlined, message: 'No companies match your search — new employers join as they post jobs.')
                    : GridView.builder(
                        padding: const EdgeInsets.all(16),
                        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.15),
                        itemCount: filtered.length,
                        itemBuilder: (context, i) {
                          final c = filtered[i];
                          return GestureDetector(
                            onTap: () => Navigator.of(context).push(MaterialPageRoute(
                                builder: (_) => FindJobsScreen(initialSearch: c['name'] as String))),
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: Theme.of(context).cardTheme.color,
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: Kit.border),
                              ),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Container(
                                  width: 42, height: 42,
                                  decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(12)),
                                  alignment: Alignment.center,
                                  child: Text((c['name'] as String).substring(0, 2).toUpperCase(),
                                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Kit.primary)),
                                ),
                                const Spacer(),
                                Text(c['name'] as String, maxLines: 1, overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: Kit.navy)),
                                const SizedBox(height: 3),
                                Text('${c['openings']} opening${c['openings'] == 1 ? '' : 's'}',
                                    style: Kit.small),
                              ]),
                            ),
                          );
                        },
                      ),
              ),
            ]),
    );
  }
}
