import 'package:flutter_test/flutter_test.dart';
import 'package:threeboxes_jobs/main.dart';

void main() {
  testWidgets('App builds and shows the splash brand', (WidgetTester tester) async {
    await tester.pumpWidget(const ThreeBoxesJobsApp());
    await tester.pump(const Duration(seconds: 2));
    expect(find.text('3 Boxes Jobs'), findsWidgets);
  });
}
