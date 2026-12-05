import 'package:flutter/material.dart';
import '../services/api_service.dart';
import 'find_jobs_screen.dart';
import 'applications_tracker_screen.dart';
import 'ai_interview_screen.dart';
import 'resume_builder_screen.dart';
import 'cv_manager_screen.dart';
import 'ai_buddy_screen.dart';
import 'skill_gap_screen.dart';
import 'job_fit_screen.dart';
import 'training_screen.dart';
import 'analytics_screen.dart';
import 'profile_screen.dart';

class MainNavigation extends StatefulWidget {
  const MainNavigation({super.key});

  @override
  State<MainNavigation> createState() => _MainNavigationState();
}

class _MainNavigationState extends State<MainNavigation> {
  int _currentIndex = 0;

  // Jobse palette
  static const _primary = Color(0xFF0F5F45);
  static const _primaryDark = Color(0xFF0B4A36);
  static const _orange = Color(0xFFF26405);
  static const _tint = Color(0xFFE6F3EC);
  static const _pinkTint = Color(0xFFFBECEC);

  Future<Map<String, dynamic>>? _homeFuture;

  @override
  void initState() {
    super.initState();
    _homeFuture = _loadHomeData();
  }

  Future<void> _refreshHome() async {
    final f = _loadHomeData();
    setState(() => _homeFuture = f);
    await f;
  }

  /// One fetch for everything the home dashboard shows. All numbers come from
  /// the live API — there is no demo fallback anywhere in this screen.
  Future<Map<String, dynamic>> _loadHomeData() async {
    final results = await Future.wait<dynamic>([
      ApiService.getApplications(),
      ApiService.getJobs(),
      ApiService.getProfile(),
      ApiService.getUserData(),
    ]);
    return {
      'applications': results[0] as List<dynamic>,
      'jobs': results[1] as List<dynamic>,
      'profile': results[2],
      'cachedUser': results[3],
    };
  }

  // ── Feature navigation (unchanged wiring) ─────────────────────────
  Widget _buildFeatureScreen(int featureId) {
    switch (featureId) {
      case 1:
        return const AiInterviewScreen();
      case 2:
        return const ResumeBuilderScreen();
      case 3:
        return const ApplicationsTrackerScreen();
      case 4:
        return const CvManagerScreen();
      case 5:
        return const AiBuddyScreen();
      case 6:
        return const SkillGapScreen();
      case 7:
        return const JobFitScreen();
      case 8:
        return const TrainingScreen();
      case 9:
        return const AnalyticsScreen();
      case 10:
        return const ProfileScreen();
      case 11:
        return const FindJobsScreen();
      default:
        return const SizedBox.shrink();
    }
  }

  void _navigateToFeature(int featureId) {
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => _buildFeatureScreen(featureId)),
    );
  }

  Future<void> _handleLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Logout'),
        content: const Text('Are you sure you want to logout?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Logout', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );

    if (confirmed == true && mounted) {
      await ApiService.clearToken();
      if (mounted) {
        Navigator.of(context).pushNamedAndRemoveUntil('/login', (route) => false);
      }
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────
  String _displayName(Map<String, dynamic> data) {
    final profile = data['profile'];
    String name = '';
    if (profile is Map<String, dynamic>) {
      final user = profile['user'] is Map<String, dynamic>
          ? profile['user'] as Map<String, dynamic>
          : profile;
      name = (user['name'] as String?) ?? '';
    }
    if (name.isEmpty) {
      final cached = data['cachedUser'];
      if (cached is Map<String, dynamic>) name = (cached['name'] as String?) ?? '';
    }
    if (name.isEmpty) return 'there';
    return name.trim().split(' ').first;
  }

  Map<String, dynamic>? _profileUser(Map<String, dynamic> data) {
    final profile = data['profile'];
    if (profile is Map<String, dynamic>) {
      if (profile['user'] is Map<String, dynamic>) {
        return profile['user'] as Map<String, dynamic>;
      }
      if (profile.containsKey('name')) return profile;
    }
    final cached = data['cachedUser'];
    return cached is Map<String, dynamic> ? cached : null;
  }

  /// Maps a raw application row onto the small shape the home cards use.
  Map<String, dynamic> _normalizeApplication(dynamic raw) {
    final app = raw is Map<String, dynamic> ? raw : <String, dynamic>{};
    final job = app['job'] is Map<String, dynamic> ? app['job'] as Map<String, dynamic> : <String, dynamic>{};
    final corporate = job['corporate'] is Map<String, dynamic>
        ? job['corporate'] as Map<String, dynamic>
        : <String, dynamic>{};
    final rawStatus = ((app['status'] as String?) ?? 'applied').toLowerCase();
    final status = switch (rawStatus) {
      'shortlisted' || 'screening' => 'interview',
      'hired' || 'accepted' => 'offer',
      'withdrawn' || 'closed' => 'rejected',
      _ => rawStatus,
    };
    final appliedIso = (app['appliedDate'] ?? app['createdAt'])?.toString() ?? '';
    return {
      'jobTitle': (job['title'] as String?) ?? 'Untitled role',
      'company': (corporate['companyName'] as String?) ?? '',
      'status': status,
      'date': appliedIso.length >= 10 ? appliedIso.substring(0, 10) : '',
    };
  }

  String _salaryLine(Map<String, dynamic> job) {
    final salaryMin = job['salaryMin'];
    final salaryMax = job['salaryMax'];
    if (salaryMin is num && salaryMax is num && salaryMin > 0 && salaryMax > 0) {
      final cur = (job['salaryCurrency'] as String?) ?? '';
      final prefix = cur == 'INR' ? '₹' : (cur == 'USD' ? '\$' : '$cur ');
      String fmt(num v) => v >= 100000 ? '${(v / 100000).toStringAsFixed(v % 100000 == 0 ? 0 : 1)}L' : v.toString();
      return '$prefix${fmt(salaryMin)} - ${fmt(salaryMax)}';
    }
    return '';
  }

  String _jobTypeLabel(String? jobType) {
    return (jobType ?? '').replaceAll('-', ' ').toUpperCase();
  }

  String _initialsOf(String name) {
    final parts = name.trim().split(' ').where((s) => s.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts[0][0].toUpperCase();
    return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
  }

  /// Profile completeness from real fields: name, phone, location, bio, skills.
  int _profilePercent(Map<String, dynamic>? user) {
    if (user == null) return 0;
    final seek = user['jobSeekerProfile'] is Map<String, dynamic>
        ? user['jobSeekerProfile'] as Map<String, dynamic>
        : <String, dynamic>{};
    final skills = seek['skills'];
    final hasSkills = (skills is List && skills.isNotEmpty) ||
        (skills is String && skills.trim().isNotEmpty);
    var filled = 0;
    if ((user['name'] as String?)?.trim().isNotEmpty == true) filled++;
    if ((user['phone'] as String?)?.trim().isNotEmpty == true) filled++;
    if ((user['location'] as String?)?.trim().isNotEmpty == true) filled++;
    if ((user['bio'] as String?)?.trim().isNotEmpty == true) filled++;
    if (hasSkills) filled++;
    return (filled / 5 * 100).round();
  }

  // ── Home Tab ──────────────────────────────────────────────────────
  Widget _buildHomeTab() {
    return FutureBuilder<Map<String, dynamic>>(
      future: _homeFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator(color: _primary));
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return _homeErrorState();
        }
        final data = snapshot.data!;
        final apps = (data['applications'] as List<dynamic>).map(_normalizeApplication).toList();
        final jobs = data['jobs'] as List<dynamic>;

        return RefreshIndicator(
          color: _primary,
          onRefresh: _refreshHome,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _buildHomeHeader(data),
                const SizedBox(height: 16),
                _buildProfileCard(_profileUser(data)),
                const SizedBox(height: 16),
                _buildStatsRow(apps),
                const SizedBox(height: 24),
                _buildSectionHeader('Recomended for you', onViewMore: () => setState(() => _currentIndex = 1)),
                const SizedBox(height: 12),
                _buildRecommendedJobs(jobs),
                const SizedBox(height: 24),
                _buildSectionHeader('Recent Activity'),
                const SizedBox(height: 12),
                _buildRecentActivity(apps),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _homeErrorState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.cloud_off, size: 56, color: _primary),
            const SizedBox(height: 12),
            const Text(
              'Could not load your dashboard. Check your connection and try again.',
              style: TextStyle(fontSize: 14, color: Colors.grey),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _refreshHome,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Try Again'),
              style: ElevatedButton.styleFrom(
                backgroundColor: _primary,
                foregroundColor: Colors.white,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildHomeHeader(Map<String, dynamic> data) {
    final name = _displayName(data);
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Hello,',
                style: TextStyle(fontSize: 14, color: Colors.grey.shade600),
              ),
              Text(
                name,
                style: const TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w700,
                  color: _primaryDark,
                ),
              ),
            ],
          ),
        ),
        Container(
          width: 44,
          height: 44,
          decoration: const BoxDecoration(color: _primary, shape: BoxShape.circle),
          alignment: Alignment.center,
          child: Text(
            _initialsOf(name),
            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 14),
          ),
        ),
      ],
    );
  }

  Widget _buildProfileCard(Map<String, dynamic>? user) {
    final percent = _profilePercent(user);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [_primaryDark, _primary],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(color: _primary.withOpacity(0.25), blurRadius: 12, offset: const Offset(0, 4)),
        ],
      ),
      child: Row(
        children: [
          SizedBox(
            width: 52,
            height: 52,
            child: Stack(
              children: [
                CircularProgressIndicator(
                  value: percent / 100,
                  backgroundColor: Colors.white.withOpacity(0.2),
                  valueColor: const AlwaysStoppedAnimation<Color>(_orange),
                  strokeWidth: 5,
                ),
                Center(
                  child: Text(
                    '$percent%',
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 16),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'COMPLETE YOUR PROFILE',
                  style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14),
                ),
                SizedBox(height: 4),
                Text(
                  'To reach more recruiters and get better matches',
                  style: TextStyle(color: Colors.white70, fontSize: 12),
                ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right, color: Colors.white),
        ],
      ),
    );
  }

  Widget _buildStatsRow(List<Map<String, dynamic>> apps) {
    final applied = apps.length;
    final interviews = apps.where((a) => a['status'] == 'interview' || a['status'] == 'offer').length;
    return Row(
      children: [
        Expanded(
          child: _statCard(
            icon: Icons.work_outline,
            value: '$applied',
            label: 'Jobs Applied',
            bg: _pinkTint,
            fg: const Color(0xFFB85B5B),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: _statCard(
            icon: Icons.calendar_today_outlined,
            value: '$interviews',
            label: 'Interviews',
            bg: _tint,
            fg: _primary,
          ),
        ),
      ],
    );
  }

  Widget _statCard({
    required IconData icon,
    required String value,
    required String label,
    required Color bg,
    required Color fg,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: fg, size: 22),
          const SizedBox(height: 8),
          Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: fg)),
          Text(label, style: TextStyle(fontSize: 12, color: fg.withOpacity(0.85))),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(String title, {VoidCallback? onViewMore}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: _primaryDark),
        ),
        if (onViewMore != null)
          GestureDetector(
            onTap: onViewMore,
            child: const Text('View More', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: _orange)),
          ),
      ],
    );
  }

  Widget _buildRecommendedJobs(List<dynamic> jobs) {
    final list = jobs.take(8).toList();
    if (list.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.grey.shade200),
        ),
        child: const Text(
          'No jobs to recommend right now — check Find Jobs for the latest openings.',
          style: TextStyle(fontSize: 13, color: Colors.grey),
        ),
      );
    }
    return SizedBox(
      height: 158,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: list.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (context, index) {
          final job = list[index] as Map<String, dynamic>;
          final corporate = job['corporate'] is Map<String, dynamic> ? job['corporate'] as Map<String, dynamic> : <String, dynamic>{};
          final title = (job['title'] as String?) ?? 'Untitled role';
          final company = (corporate['companyName'] as String?) ?? '';
          final location = (job['location'] as String?) ?? '';
          final subtitle = [company, location].where((s) => s.isNotEmpty).join(' · ');
          final salary = _salaryLine(job);
          final type = _jobTypeLabel(job['jobType'] as String?);

          return Container(
            width: 230,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(color: _tint, borderRadius: BorderRadius.circular(9)),
                      child: const Icon(Icons.work_outline, size: 18, color: _primary),
                    ),
                    const Spacer(),
                    Flexible(
                      child: Text(
                        type,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: _orange, letterSpacing: 0.3),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF1B2B24), height: 1.2),
                ),
                const Spacer(),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                ),
                if (salary.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      salary,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _primary),
                    ),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildRecentActivity(List<Map<String, dynamic>> apps) {
    if (apps.isEmpty) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.grey.shade200),
        ),
        child: const Text(
          'Nothing here yet — when you apply to jobs, your updates will show up here.',
          style: TextStyle(fontSize: 13, color: Colors.grey),
        ),
      );
    }

    final recent = apps.take(4).toList();
    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Column(
        children: [
          for (var i = 0; i < recent.length; i++)
            Column(
              children: [
                if (i > 0) Divider(height: 1, color: Colors.grey.shade100),
                ListTile(
                  leading: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: const BoxDecoration(color: _tint, shape: BoxShape.circle),
                    child: Icon(_statusIcon(recent[i]['status'] as String?), color: _statusColor(recent[i]['status'] as String?), size: 18),
                  ),
                  title: Text(
                    recent[i]['jobTitle'] as String? ?? 'Untitled role',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500),
                  ),
                  subtitle: Text(
                    _activitySubtitle(recent[i]),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.5, color: Colors.grey.shade600),
                  ),
                  trailing: Text(
                    _statusLabel(recent[i]['status'] as String?),
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: _statusColor(recent[i]['status'] as String?)),
                  ),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
                ),
              ],
            ),
        ],
      ),
    );
  }

  String _activitySubtitle(Map<String, dynamic> app) {
    final company = app['company'] as String? ?? '';
    final date = app['date'] as String? ?? '';
    final parts = <String>[
      if (company.isNotEmpty) 'at $company',
      if (date.isNotEmpty) date,
    ];
    return parts.isEmpty ? 'Application' : parts.join(' · ');
  }

  Color _statusColor(String? status) {
    switch (status) {
      case 'offer':
        return _primary;
      case 'interview':
        return const Color(0xFF12815B);
      case 'rejected':
        return const Color(0xFFB85B5B);
      default:
        return _orange;
    }
  }

  IconData _statusIcon(String? status) {
    switch (status) {
      case 'offer':
        return Icons.card_giftcard;
      case 'interview':
        return Icons.calendar_today_outlined;
      case 'rejected':
        return Icons.cancel_outlined;
      default:
        return Icons.send;
    }
  }

  String _statusLabel(String? status) {
    switch (status) {
      case 'offer':
        return 'Offer';
      case 'interview':
        return 'Interview';
      case 'rejected':
        return 'Rejected';
      default:
        return 'Applied';
    }
  }

  // ── Other Tabs ────────────────────────────────────────────────────
  Widget _buildFindJobsTab() => const FindJobsScreen();

  Widget _buildApplicationsTab() => const ApplicationsTrackerScreen();

  Widget _buildMoreTab() {
    final features = [
      _FeatureItem(icon: Icons.psychology, label: 'AI Interview', id: 1),
      _FeatureItem(icon: Icons.description_outlined, label: 'Resume Builder', id: 2),
      _FeatureItem(icon: Icons.track_changes, label: 'Applications Tracker', id: 3),
      _FeatureItem(icon: Icons.folder_open, label: 'CV Manager', id: 4),
      _FeatureItem(icon: Icons.smart_toy_outlined, label: 'AI Buddy', id: 5),
      _FeatureItem(icon: Icons.trending_up, label: 'Skill Gap', id: 6),
      _FeatureItem(icon: Icons.work_outline, label: 'Job Fit', id: 7),
      _FeatureItem(icon: Icons.school_outlined, label: 'Training', id: 8),
      _FeatureItem(icon: Icons.bar_chart, label: 'Analytics', id: 9),
      _FeatureItem(icon: Icons.person_outline, label: 'My Profile', id: 10),
    ];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'More Features',
            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: _primaryDark),
          ),
          const SizedBox(height: 16),
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 2,
              childAspectRatio: 1.1,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
            ),
            itemCount: features.length,
            itemBuilder: (context, index) {
              final f = features[index];
              return _buildFeatureCard(f);
            },
          ),
          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: _handleLogout,
              icon: const Icon(Icons.logout, color: Colors.red),
              label: const Text(
                'Logout',
                style: TextStyle(color: Colors.red, fontWeight: FontWeight.w600),
              ),
              style: OutlinedButton.styleFrom(
                side: const BorderSide(color: Colors.red),
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
          ),
          const SizedBox(height: 16),
        ],
      ),
    );
  }

  Widget _buildFeatureCard(_FeatureItem feature) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: Colors.grey.shade200),
      ),
      child: InkWell(
        onTap: () => _navigateToFeature(feature.id),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: _tint,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(feature.icon, color: _primary, size: 28),
              ),
              const SizedBox(height: 12),
              Text(
                feature.label,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ── Build ─────────────────────────────────────────────────────────
  @override
  Widget build(BuildContext context) {
    final tabs = [
      _buildHomeTab(),
      _buildFindJobsTab(),
      _buildApplicationsTab(),
      _buildMoreTab(),
    ];

    return Scaffold(
      body: IndexedStack(
        index: _currentIndex,
        children: tabs,
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (index) => setState(() => _currentIndex = index),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.search_outlined),
            selectedIcon: Icon(Icons.search),
            label: 'Find Jobs',
          ),
          NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'Applications',
          ),
          NavigationDestination(
            icon: Icon(Icons.more_horiz),
            selectedIcon: Icon(Icons.more_horiz),
            label: 'More',
          ),
        ],
      ),
    );
  }
}

// ── Helper classes ──────────────────────────────────────────────────
class _FeatureItem {
  final IconData icon;
  final String label;
  final int id;

  const _FeatureItem({required this.icon, required this.label, required this.id});
}
