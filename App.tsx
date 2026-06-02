import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TouchableOpacity,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
} from 'react-native';
// Updated to use the modern, New Architecture-compatible voice library
import Voice, {
  SpeechResultsEvent,
  SpeechErrorEvent,
} from '@dev-amirzubair/react-native-voice';

// 1. 👈 IMPORT FIRESTORE AT THE TOP HERE
import firestore from '@react-native-firebase/firestore';

function App(): React.JSX.Element {
  const [isListening, setIsListening] = useState<boolean>(false);
  const [recognizedText, setRecognizedText] = useState<string>('');
  const [errorStatus, setErrorStatus] = useState<string>('');

  useEffect(() => {
    // Bind Voice library event listeners directly to the standard package instance
    Voice.onSpeechStart = onSpeechStart;
    Voice.onSpeechEnd = onSpeechEnd;
    Voice.onSpeechError = onSpeechError;
    Voice.onSpeechResults = onSpeechResults;

    // Request audio record permission on boot
    requestMicrophonePermission();

    // Clean up listeners when component unmounts
    return () => {
      Voice.destroy().then(Voice.removeAllListeners);
    };
  }, []);

  const requestMicrophonePermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'This app needs access to your microphone to convert speech to text.',
            buttonNeutral: 'Ask Me Later',
            buttonNegative: 'Cancel',
            buttonPositive: 'OK',
          }
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setErrorStatus('Microphone permission denied.');
        }
      } catch (err) {
        console.warn(err);
      }
    }
  };

  // Callback Functions
  const onSpeechStart = () => {
    setIsListening(true);
    setErrorStatus('');
  };

  const onSpeechEnd = () => {
    setIsListening(false);
  };

  const onSpeechError = (e: SpeechErrorEvent) => {
    setErrorStatus(e.error?.message || 'An error occurred during recognition.');
    setIsListening(false);
  };

  // 2. 👈 FUNCTION TO PUSH CONVERTED TEXT TO THE CLOUD
  const saveToFirebase = async (textToUpload: string) => {
    if (!textToUpload.trim()) return;
    
    try {
      await firestore()
        .collection('transcripts')
        .add({
          text: textToUpload,
          createdAt: firestore.FieldValue.serverTimestamp(), // Adds an automatic database timestamp
        });
      console.log('🎉 Text successfully uploaded to Firestore!');
    } catch (error) {
      console.error('❌ Error uploading to Firestore: ', error);
      setErrorStatus('Failed to sync data to the cloud.');
    }
  };

  const onSpeechResults = (e: SpeechResultsEvent) => {
    if (e.value && e.value.length > 0) {
      const liveText = e.value[0]; // Grab the top high-confidence text match
      setRecognizedText(liveText); 
      
      // 3. 👈 TRIGGER THE CLOUD UPLOAD AUTOMATICALLY
      saveToFirebase(liveText);
    }
  };

  // Action Controllers
  const startListening = async () => {
    try {
      setRecognizedText('');
      setErrorStatus('');
      await Voice.start('en-US'); // Set to English language parsing
    } catch (e) {
      console.error(e);
    }
  };

  const stopListening = async () => {
    try {
      await Voice.stop();
      setIsListening(false);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.mainTitle}>Voice to Text</Text>

      <View style={styles.cardContainer}>
        <Text style={styles.label}>Recognized Output:</Text>
        <Text style={styles.transcriptText}>
          {recognizedText || (isListening ? 'Listening carefully...' : 'Tap Start and begin speaking...')}
        </Text>
      </View>

      {errorStatus ? <Text style={styles.errorText}>{errorStatus}</Text> : null}

      <View style={styles.statusBox}>
        {isListening && <ActivityIndicator size="small" color="#1e88e5" style={{ marginRight: 8 }} />}
        <Text style={[styles.statusText, { color: isListening ? '#1e88e5' : '#757575' }]}>
          Status: {isListening ? 'Active (Microphone On)' : 'Idle'}
        </Text>
      </View>

      <View style={styles.buttonRow}>
        {!isListening ? (
          <TouchableOpacity style={[styles.btn, styles.startBtn]} onPress={startListening}>
            <Text style={styles.btnText}>Start Recording</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.btn, styles.stopBtn]} onPress={stopListening}>
            <Text style={styles.btnText}>Stop & Process</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    padding: 24,
    justifyContent: 'space-between',
  },
  mainTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1a1a1a',
    textAlign: 'center',
    marginTop: 20,
  },
  cardContainer: {
    flex: 0.6,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9e9e9e',
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  transcriptText: {
    fontSize: 18,
    color: '#212121',
    lineHeight: 26,
  },
  statusBox: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 10,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    color: '#e53935',
    textAlign: 'center',
    fontWeight: '500',
    marginVertical: 5,
  },
  buttonRow: {
    marginBottom: 40,
  },
  btn: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  startBtn: {
    backgroundColor: '#1e88e5',
  },
  stopBtn: {
    backgroundColor: '#e53935',
  },
  btnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
});

export default App;