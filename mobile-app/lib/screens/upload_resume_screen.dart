import 'package:flutter/material.dart';
import 'package:file_picker/file_picker.dart';
import '../theme/kit.dart';
import '../services/api_service.dart';

/// Kit "Update your resume" — fully dynamic: lists the user's real resumes
/// from the web app, uploads PDF/DOCX files (text extracted + parsed on the
/// server), lets the user set a default or delete them.
class UploadResumeScreen extends StatefulWidget {
  const UploadResumeScreen({super.key});
  @override
  State<UploadResumeScreen> createState() => _UploadResumeScreenState();
}

class _UploadResumeScreenState extends State<UploadResumeScreen> {
  List<dynamic> _resumes = [];
  bool _loading = true;
  bool _uploading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final resumes = await ApiService.getResumes();
      if (mounted) setState(() { _resumes = resumes; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _loading = false; _error = 'Could not load your resumes — pull down to retry.'; });
    }
  }

  Future<void> _upload() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'doc', 'docx', 'txt'],
      withData: false,
    );
    if (result == null || result.files.single.path == null) return;
    setState(() => _uploading = true);
    try {
      final response = await ApiService.uploadResumeFile(result.files.single.path!);
      if (!mounted) return;
      if (response['resume'] != null) {
        final parse = response['parse'] as Map?;
        await _load();
        _showParseSheet(parse);
      } else {
        _snack((response['error'] ?? 'Upload failed — try again').toString());
        setState(() => _uploading = false);
      }
    } catch (e) {
      if (mounted) { _snack('Upload failed — check your connection and try again'); setState(() => _uploading = false); }
    }
  }

  void _showParseSheet(Map? parse) {
    if (parse == null) return;
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(24),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(
              width: 40, height: 40,
              decoration: BoxDecoration(color: Kit.primary.withOpacity(0.08), borderRadius: BorderRadius.circular(12)),
              child: const Icon(Icons.auto_awesome, color: Kit.primary, size: 20),
            ),
            const SizedBox(width: 12),
            const Expanded(child: Text('Resume parsed', style: Kit.h2)),
          ]),
          const SizedBox(height: 14),
          Text('We read your resume and filed it automatically:', style: Kit.small),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            _chip('${parse['skillsFound'] ?? 0} skills'),
            _chip('${parse['experienceEntries'] ?? 0} experience'),
            _chip('${parse['educationEntries'] ?? 0} education'),
            if (parse['certifications'] != null) _chip('${parse['certifications']} certifications'),
            if (parse['contactFound'] == true) _chip('Contact details found'),
          ]),
          const SizedBox(height: 18),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(onPressed: () => Navigator.pop(ctx), child: const Text('Done')),
          ),
        ]),
      ),
    );
  }

  Widget _chip(String label) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(8)),
    child: Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Kit.primary)),
  );

  Future<void> _setDefault(Map resume) async {
    try {
      final response = await ApiService.updateResume({'id': resume['id'], 'isDefault': true});
      if (!mounted) return;
      if (response['error'] == null) {
        _snack('Set as your default resume', Kit.green);
        _load();
      } else {
        _snack(response['error'].toString());
      }
    } catch (_) { _snack('Could not update — try again'); }
  }

  Future<void> _delete(Map resume) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete resume?'),
        content: Text('"${resume['title']}" will be removed from your account.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete', style: TextStyle(color: Kit.red))),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ApiService.deleteResume(resume['id'].toString());
      _snack('Resume deleted', Kit.green);
      _load();
    } catch (_) { _snack('Could not delete — try again'); }
  }

  void _snack(String message, [Color color = Kit.red]) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message), backgroundColor: color,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ));
  }

  String _fmtDate(dynamic iso) {
    final d = DateTime.tryParse(iso?.toString() ?? '');
    if (d == null) return '';
    return '${d.day}/${d.month}/${d.year}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Theme.of(context).scaffoldBackgroundColor,
      appBar: const PreferredSize(preferredSize: Size.fromHeight(kToolbarHeight), child: KitHeader(title: 'Update your resume')),
      body: RefreshIndicator(
        color: Kit.primary,
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator(color: Kit.primary))
            : ListView(
                padding: const EdgeInsets.all(16),
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  // Upload card (kit hero)
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Kit.primary, Color(0xFF0040FF)]),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Column(children: [
                      Container(
                        width: 52, height: 52,
                        decoration: BoxDecoration(color: Colors.white.withOpacity(0.14), borderRadius: BorderRadius.circular(14)),
                        child: const Icon(Icons.cloud_upload_outlined, color: Colors.white, size: 26),
                      ),
                      const SizedBox(height: 12),
                      const Text('Upload your resume', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: Colors.white)),
                      const SizedBox(height: 4),
                      Text('PDF, DOCX or TXT · we read it automatically and file it under your profile',
                          textAlign: TextAlign.center, style: TextStyle(fontSize: 11.5, color: Colors.white.withOpacity(0.85))),
                      const SizedBox(height: 16),
                      SizedBox(
                        width: double.infinity, height: 44,
                        child: ElevatedButton(
                          style: ElevatedButton.styleFrom(backgroundColor: Colors.white, foregroundColor: Kit.primary, elevation: 0),
                          onPressed: _uploading ? null : _upload,
                          child: _uploading
                              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.4))
                              : const Text('Choose file', style: TextStyle(fontWeight: FontWeight.w700)),
                        ),
                      ),
                    ]),
                  ),
                  const SizedBox(height: 20),
                  Text('Your resumes (${_resumes.length})', style: Kit.h2),
                  const SizedBox(height: 10),
                  if (_error != null)
                    KitEmpty(icon: Icons.cloud_off_outlined, message: _error!)
                  else if (_resumes.isEmpty)
                    const KitEmpty(
                        icon: Icons.description_outlined,
                        message: 'No resumes yet — upload your first one above, or create one from scratch and it will appear here.')
                  else
                    ..._resumes.map((raw) {
                      final resume = raw as Map<String, dynamic>;
                      final isDefault = resume['isDefault'] == true;
                      final source = resume['uploadSource'] == true;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: Theme.of(context).cardTheme.color,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: isDefault ? Kit.primary.withOpacity(0.5) : Kit.border),
                        ),
                        child: Row(children: [
                          Container(
                            width: 42, height: 42,
                            decoration: BoxDecoration(color: Kit.chipBg, borderRadius: BorderRadius.circular(12)),
                            child: const Icon(Icons.description_outlined, color: Kit.primary, size: 20),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text((resume['title'] ?? 'Resume').toString(),
                                  maxLines: 1, overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: Kit.navy)),
                              const SizedBox(height: 3),
                              Text(
                                [if (source) (resume['fileName'] ?? 'uploaded file'), _fmtDate(resume['updatedAt']), if (isDefault) 'default']
                                    .where((s) => s.toString().isNotEmpty)
                                    .join(' · '),
                                maxLines: 1, overflow: TextOverflow.ellipsis, style: Kit.small,
                              ),
                            ]),
                          ),
                          PopupMenuButton<String>(
                            color: Colors.white,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            onSelected: (action) {
                              if (action == 'default') _setDefault(resume);
                              if (action == 'delete') _delete(resume);
                            },
                            itemBuilder: (_) => const [
                              PopupMenuItem(value: 'default', child: Text('Set as default', style: TextStyle(fontSize: 13))),
                              PopupMenuItem(value: 'delete', child: Text('Delete', style: TextStyle(fontSize: 13, color: Kit.red))),
                            ],
                          ),
                        ]),
                      );
                    }),
                ],
              ),
      ),
    );
  }
}
