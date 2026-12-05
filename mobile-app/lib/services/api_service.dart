import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ApiService {
  /// Shared prefs handle used by the auth screens for remember-me etc.
  static Future<SharedPreferences> get prefs => SharedPreferences.getInstance();

  // The production API. (The compiled APK in the repo was additionally
  // binary-patched from the old broken 3boxesjobportal.vercel.app host —
  // see scripts/patch-apk-api-host.py — future builds use this directly.)
  static const String _defaultBaseUrl = 'https://3boxesjobs.com';
  static String baseUrl = const String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: _defaultBaseUrl,
  );

  static String? _token;

  static Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _token = prefs.getString('auth_token');
  }

  static bool get hasToken => _token != null && _token!.isNotEmpty;

  /// Validates the stored token against /api/auth/me — used by the auth gate
  /// to restore a session ("remember me") instead of always showing the login.
  static Future<Map<String, dynamic>?> restoreSession() async {
    if (!hasToken) return null;
    try {
      final response = await http.get(
        Uri.parse('$baseUrl/api/auth/me'),
        headers: _headers,
      ).timeout(const Duration(seconds: 12));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final user = (data['user'] ?? data) as Map<String, dynamic>;
        await saveUserData(user);
        return user;
      }
      if (response.statusCode == 401 || response.statusCode == 403) {
        await clearToken();
      }
    } catch (_) {
      // Offline / timeout: keep the token, the gate can enter the app offline.
      return await getUserData();
    }
    return null;
  }

  static Future<void> saveToken(String token) async {
    _token = token;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('auth_token', token);
  }

  static Future<void> clearToken() async {
    _token = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('auth_token');
    await prefs.remove('user_data');
  }

  static Future<void> saveUserData(Map<String, dynamic> data) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('user_data', jsonEncode(data));
  }

  static Future<Map<String, dynamic>?> getUserData() async {
    final prefs = await SharedPreferences.getInstance();
    final data = prefs.getString('user_data');
    if (data != null) {
      return jsonDecode(data);
    }
    return null;
  }

  static Map<String, String> get _headers => {
    'Content-Type': 'application/json',
    if (_token != null) 'Authorization': 'Bearer $_token',
  };

  // Auth
  static Future<Map<String, dynamic>> login(String email, String password, {String role = 'candidate'}) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/auth/login'),
      headers: _headers,
      body: jsonEncode({'email': email, 'password': password, 'role': role}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 && data['token'] != null) {
      await saveToken(data['token']);
      await saveUserData(data['user'] ?? {});
    }
    return data;
  }

  /// Second step of a 2FA login: exchange the tempToken + OTP for a real token.
  static Future<Map<String, dynamic>> loginWithOtp(String tempToken, String otp) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/auth/login'),
      headers: _headers,
      body: jsonEncode({'tempToken': tempToken, 'otp': otp}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 && data['token'] != null) {
      await saveToken(data['token']);
      await saveUserData(data['user'] ?? {});
    }
    return data;
  }

  /// Sends the reset link for the given account e-mail (forgot password).
  static Future<Map<String, dynamic>> forgotPassword(String email) async {
    return await _post('/api/auth/forgot-password', {'email': email});
  }

  /// Exchanges a Google Sign-In ID token for an app session token. The
  /// backend verifies the token with Google and finds or creates the account.
  static Future<Map<String, dynamic>> googleLogin(String idToken) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/auth/google-mobile'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'idToken': idToken}),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode == 200 && data['token'] != null) {
      await saveToken(data['token']);
      await saveUserData(data['user'] ?? {});
    }
    return data;
  }

  static Future<Map<String, dynamic>> register(Map<String, dynamic> userData) async {
    final response = await http.post(
      Uri.parse('$baseUrl/api/auth/register'),
      headers: _headers,
      body: jsonEncode(userData),
    );
    return jsonDecode(response.body);
  }

  // Generic GET
  static Future<dynamic> _get(String endpoint, {Map<String, String>? queryParams}) async {
    final uri = Uri.parse('$baseUrl$endpoint').replace(queryParameters: queryParams);
    final response = await http.get(uri, headers: _headers);
    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    }
    return {'error': 'Request failed', 'statusCode': response.statusCode};
  }

  // Generic POST
  static Future<Map<String, dynamic>> _post(String endpoint, Map<String, dynamic> body, {String method = 'POST'}) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final response = method == 'POST'
        ? await http.post(uri, headers: _headers, body: jsonEncode(body))
        : method == 'PUT'
            ? await http.put(uri, headers: _headers, body: jsonEncode(body))
            : await http.delete(uri, headers: _headers, body: jsonEncode(body));
    return jsonDecode(response.body);
  }

  // Extract list from response
  static List<dynamic> _extractList(dynamic response) {
    if (response is List) return response;
    if (response is Map) {
      if (response['data'] is List) return response['data'];
      if (response['jobs'] is List) return response['jobs'];
      if (response['applications'] is List) return response['applications'];
      if (response['results'] is List) return response['results'];
    }
    return [];
  }

  // Jobs
  static Future<Map<String, dynamic>> getJobsRaw({Map<String, String>? queryParams}) async {
    return await _get('/api/jobs', queryParams: queryParams);
  }

  static Future<List<dynamic>> getJobs({Map<String, String>? queryParams}) async {
    final response = await _get('/api/jobs', queryParams: queryParams);
    return _extractList(response);
  }

  static Future<Map<String, dynamic>> getJob(String id) async {
    return await _get('/api/jobs/$id');
  }

  // Applications
  static Future<List<dynamic>> getApplications() async {
    final response = await _get('/api/applications');
    return _extractList(response);
  }

  static Future<Map<String, dynamic>> applyToJob(String jobId, {Map<String, dynamic>? extra}) async {
    return await _post('/api/applications', {'jobId': jobId, ...?extra});
  }

  // Skills
  static Future<List<dynamic>> getSkills() async {
    final response = await _get('/api/skills');
    return _extractList(response);
  }

  // Training
  static Future<List<dynamic>> getTrainingCourses() async {
    final response = await _get('/api/training');
    return _extractList(response);
  }

  // Resumes / CV
  static Future<List<dynamic>> getResumes() async {
    final response = await _get('/api/resumes');
    return _extractList(response);
  }

  static Future<Map<String, dynamic>> createResume(Map<String, dynamic> data) async {
    return await _post('/api/resumes', data);
  }

  // Analytics
  static Future<Map<String, dynamic>> getAnalytics() async {
    return await _get('/api/analytics');
  }

  // AI Interview
  static Future<Map<String, dynamic>> startInterview({String type = 'behavioral'}) async {
    return await _post('/api/interviews/start', {'type': type});
  }

  static Future<Map<String, dynamic>> submitInterviewAnswer(String interviewId, String answer) async {
    return await _post('/api/interviews/$interviewId/answer', {'answer': answer});
  }

  // AI Buddy
  static Future<Map<String, dynamic>> sendBuddyMessage(String message, {String? sessionId}) async {
    return await _post('/api/ai-buddy/chat', {'message': message, if (sessionId != null) 'sessionId': sessionId});
  }

  // Skill Gap
  static Future<Map<String, dynamic>> analyzeSkillGap({String? targetJob}) async {
    return await _post('/api/skills/gap-analysis', {if (targetJob != null) 'targetJob': targetJob});
  }

  // Job Fit
  static Future<Map<String, dynamic>> evaluateJobFit(String jobId) async {
    return await _post('/api/jobs/$jobId/fit-evaluation', {});
  }

  // Profile
  static Future<Map<String, dynamic>> getProfile() async {
    return await _get('/api/profile');
  }

  static Future<Map<String, dynamic>> updateProfile(Map<String, dynamic> data) async {
    final response = await http.put(
      Uri.parse('$baseUrl/api/profile'),
      headers: _headers,
      body: jsonEncode(data),
    );
    return jsonDecode(response.body);
  }

  // Company / Corp
  static Future<List<dynamic>> getCompanyJobs() async {
    final response = await _get('/api/company/jobs');
    return _extractList(response);
  }

  static Future<List<dynamic>> getCompanyApplications() async {
    final response = await _get('/api/company/applications');
    return _extractList(response);
  }

  // Find Candidates
  static Future<List<dynamic>> findCandidates({Map<String, String>? queryParams}) async {
    final response = await _get('/api/candidates', queryParams: queryParams);
    return _extractList(response);
  }

  // ── Verification & account (kit screens) ──────────────────
  static Future<Map<String, dynamic>> sendVerificationOtp(String email) async {
    return await _post('/api/auth/verify-email', {'email': email});
  }

  static Future<Map<String, dynamic>> verifyEmailOtp(String email, String otp) async {
    return await _put('/api/auth/verify-email', {'email': email, 'otp': otp});
  }

  static Future<Map<String, dynamic>> changePassword(String userId, String current, String next) async {
    return await _post('/api/auth/change-password', {'userId': userId, 'currentPassword': current, 'newPassword': next});
  }

  static Future<Map<String, dynamic>> getNotifications({int limit = 30}) async {
    return await _get('/api/notifications?limit=$limit');
  }

  static Future<Map<String, dynamic>> markNotificationsRead() async {
    return await _put('/api/notifications', {'all': true});
  }

  // ── Saved jobs (kit Saved screen) ─────────────────────────
  static Future<List<dynamic>> getSavedJobs() async => _extractList(await _get('/api/saved-jobs'));
  static Future<Map<String, dynamic>> saveJob(String jobId) async => _post('/api/saved-jobs', {'jobId': jobId});
  static Future<Map<String, dynamic>> unsaveJob(String jobId) async {
    final uri = Uri.parse('$baseUrl/api/saved-jobs');
    final response = await http.delete(uri, headers: _headers, body: jsonEncode({'jobId': jobId}));
    return jsonDecode(response.body);
  }

  static Future<Map<String, dynamic>> _put(String endpoint, Map<String, dynamic> body) async {
    final response = await http.put(Uri.parse('$baseUrl$endpoint'), headers: _headers, body: jsonEncode(body));
    return jsonDecode(response.body);
  }

  // ── Resume management (upload / update / delete) ──────────────────
  static Future<Map<String, dynamic>> updateResume(Map<String, dynamic> data) async {
    return await _post('/api/resumes', data, method: 'PUT');
  }

  static Future<Map<String, dynamic>> deleteResume(String id) async {
    return await _post('/api/resumes', {'id': id}, method: 'DELETE');
  }

  /// Uploads a resume file (PDF/DOCX/DOC/TXT) — server extracts the text,
  /// parses it into sections and creates the Resume. Returns { resume, parse }.
  static Future<Map<String, dynamic>> uploadResumeFile(String filePath, {String? title}) async {
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/api/resumes/upload'))
      ..headers['Authorization'] = _headers['Authorization'] ?? ''
      ..files.add(await http.MultipartFile.fromPath('file', filePath));
    if (title != null && title.isNotEmpty) request.fields['title'] = title;
    final streamed = await request.send().timeout(const Duration(seconds: 90));
    final response = await http.Response.fromStream(streamed);
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  // ── Profile photo ─────────────────────────────────────────────────
  static Future<Map<String, dynamic>> uploadAvatar(String dataUrl) async {
    return await _post('/api/profile/avatar', {'dataUrl': dataUrl});
  }

  static Future<Map<String, dynamic>> removeAvatar() async {
    return await _post('/api/profile/avatar', {}, method: 'DELETE');
  }

  // ── Google sign-in via device pairing (browser on 3boxesjobs.com) ─
  static Future<Map<String, dynamic>> claimDevicePairing(String code) async {
    final response = await http.get(
      Uri.parse('$baseUrl/api/auth/device-pair?code=${Uri.encodeComponent(code)}'),
      headers: {'Content-Type': 'application/json'},
    ).timeout(const Duration(seconds: 20));
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode == 200 && data['token'] != null) {
      await saveToken(data['token'] as String);
      await saveUserData((data['user'] as Map?)?.cast<String, dynamic>() ?? {});
    }
    return data;
  }
}
