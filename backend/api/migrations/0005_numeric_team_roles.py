from django.db import migrations, models

OLD_TO_NEW = {'owner': 1, 'lead': 2, 'member': 3}
NEW_TO_OLD = {1: 'owner', 2: 'lead'}


def to_numbers(apps, schema_editor):
    TeamMembership = apps.get_model('api', 'TeamMembership')
    for old, new in OLD_TO_NEW.items():
        TeamMembership.objects.filter(role=old).update(role_number=new)


def to_names(apps, schema_editor):
    TeamMembership = apps.get_model('api', 'TeamMembership')
    for membership in TeamMembership.objects.all():
        membership.role = NEW_TO_OLD.get(membership.role_number, 'member')
        membership.save(update_fields=['role'])


class Migration(migrations.Migration):
    """Team roles become numbers, 1 (owner, highest) to 6 (member 4)."""

    dependencies = [
        ('api', '0004_lead_role_and_creator_root'),
    ]

    operations = [
        # A new column, filled from the old one, then swapped in: casting the text
        # column in place would turn every role into 0.
        migrations.AddField(
            model_name='teammembership',
            name='role_number',
            field=models.PositiveSmallIntegerField(default=3),
        ),
        migrations.RunPython(to_numbers, to_names),
        migrations.RemoveField(model_name='teammembership', name='role'),
        migrations.RenameField(
            model_name='teammembership', old_name='role_number', new_name='role'
        ),
        migrations.AlterField(
            model_name='teammembership',
            name='role',
            field=models.PositiveSmallIntegerField(
                choices=[
                    (1, 'Owner'), (2, 'Team lead'), (3, 'Member 1'),
                    (4, 'Member 2'), (5, 'Member 3'), (6, 'Member 4'),
                ],
                default=3,
            ),
        ),
        migrations.AddConstraint(
            model_name='teammembership',
            constraint=models.CheckConstraint(
                condition=models.Q(('role__gte', 1), ('role__lte', 6)), name='team_role_1_to_6'
            ),
        ),
    ]
