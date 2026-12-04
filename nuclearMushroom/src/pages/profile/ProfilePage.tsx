import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { selectCurrentUser } from '@/store/user/user.slice';
import { fetchUser } from '@/store/user/user.thunks';

import { ProfileHeader } from './components/profile-header/ProfileHeader';

/** Profile screen: the title, then the current user's photo, name and role. */
export default function ProfilePage() {
  const colors = useColors();
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();

  // Refresh the user each time the page mounts; the saved copy shows meanwhile.
  useEffect(() => {
    dispatch(fetchUser());
  }, [dispatch]);

  return (
    <SafeAreaView
      // No bottom edge: the navbar below already covers the bottom safe area.
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          Profile
        </Text>

        {user ? (
          <ProfileHeader username={user.username} role={user.role} imageUrl={user.imageUrl} />
        ) : (
          // Before the first fetch finishes (or if it fails with nothing saved).
          <ProfileHeader username="Not signed in" role="" />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
});
