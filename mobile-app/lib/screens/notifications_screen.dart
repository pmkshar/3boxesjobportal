import 'package:flutter/material.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit "Notification" screen — live list from /api/notifications, mark-all-read.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<dynamic> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await ApiService.getNotifications();
      if (mounted) setState(() { _items = (data['notifications'] as List<dynamic>? ?? []); _loading = false; });
    } catch (e) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAllRead() async {
    await ApiService.markNotificationsRead();
    if (mounted) _load();
  }

  Color _iconColor(String type) {
    switch (type.toLowerCase()) {
      case 'application': return Kit.green;
      case 'interview': return Kit.primary;
      case 'job': return Kit.orange;
      case 'offer': return Kit.yellow;
      default: return Kit.muted;
    }
  }

  IconData _icon(String type) {
    switch (type.toLowerCase()) {
      case 'application': return Icons.description_outlined;
      case 'interview': return Icons.videocam_outlined;
      case 'job': return Icons.work_outline;
      case 'offer': return Icons.card_giftcard_outlined;
      default: return Icons.notifications_none;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(kToolbarHeight),
        child: KitHeader(title: 'Notification', showBack: true, trailing: _items.isEmpty ? null : IconButton(
          onPressed: _markAllRead,
          icon: const Icon(Icons.done_all, size: 20, color: Colors.white),
        )),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Kit.primary))
          : _items.isEmpty
              ? KitEmpty(icon: Icons.notifications_off_outlined, message: 'You have no notifications yet — application updates and interview invites land here.')
              : ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  itemBuilder: (context, i) {
                    final n = _items[i] as Map;
                    final isRead = n['isRead'] == true;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Theme.of(context).cardTheme.color,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: isRead ? Kit.border : Kit.primary.withOpacity(0.35)),
                      ),
                      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Container(
                          width: 36, height: 36,
                          decoration: BoxDecoration(color: _iconColor((n['type'] ?? '').toString()).withOpacity(0.14), borderRadius: BorderRadius.circular(10)),
                          child: Icon(_icon((n['type'] ?? '').toString()), size: 18, color: _iconColor((n['type'] ?? '').toString())),
                        ),
                        const SizedBox(width: 10),
                        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text((n['title'] ?? 'Notification').toString(),
                              maxLines: 1, overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 13.5, fontWeight: isRead ? FontWeight.w600 : FontWeight.w800, color: Kit.navy)),
                          const SizedBox(height: 3),
                          Text((n['message'] ?? '').toString(), maxLines: 2, overflow: TextOverflow.ellipsis, style: Kit.small),
                        ])),
                      ]),
                    );
                  },
                ),
    );
  }
}
