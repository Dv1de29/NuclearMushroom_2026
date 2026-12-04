import { Image } from 'expo-image';
import { User } from 'lucide-react-native';
import { Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { AVATAR_SIZE, styles } from './styles';

interface ProfileHeaderProps {
  username: string;
  role: string;
  /** Profile photo. Without one, a person icon is shown instead. */
  imageUrl?: string;
}

/** Round profile photo with the username and role centered under it. */
export function ProfileHeader({ username, role, imageUrl }: ProfileHeaderProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      {/* The background also shows while the photo loads. */}
      <View style={[styles.avatar, { backgroundColor: colors.surface.underground }]}>
        {imageUrl ? (
          <Image
            source={imageUrl}
            style={styles.avatar}
            contentFit="cover"
            transition={200}
            accessibilityLabel={`${username}'s profile photo`}
          />
        ) : (
          <User color={colors.text.tertiary} size={AVATAR_SIZE / 2} />
        )}
      </View>

      <Text style={[styles.username, { color: colors.text.primary }]}>{username}</Text>
      {role ? <Text style={[styles.role, { color: colors.text.secondary }]}>{role}</Text> : null}
    </View>
  );
}
