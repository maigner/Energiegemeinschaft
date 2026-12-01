# Zeitpunkt des Anschreibens "Zaehlpunkt abgelehnt": der Vorstand schickt es
# je Mitglied von /board/members/invalid, die Spalte zeigt dort, wer schon
# angeschrieben wurde (Website: lib/server/mail/reminders/
# invalidPointNoticeContent.js, db/members/memberChecks.js).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('members', '0043_energyreportlog_correction_sent_at'),
    ]

    operations = [
        migrations.AddField(
            model_name='measurementpoint',
            name='invalid_notice_sent_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
