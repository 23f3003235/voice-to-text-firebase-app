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
  FlatList,
} from 'react-native';
// Updated to use the modern, New Architecture-compatible voice library
import Voice, {
  SpeechResultsEvent,
  SpeechErrorEvent,
} from '@dev-amirzubair/react-native-voice';

// Firebase Firestore Import
import firestore from '@react-native-firebase/firestore';

// Vector Icons Import for the Microphone Logo
import Icon from 'react-native-vector-icons/FontAwesome';

function App(): React.JSX.Element {
  const [isListening, setIsListening] = useState<boolean>(false);
  const [recognizedText, setRecognizedText] = useState<string>('');
  const [errorStatus, setErrorStatus] = useState<string>('');
  // State to hold live records fetched from Firebase
  const [cloudTranscripts, setCloudTranscripts] = useState<any[]>([]);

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

  // Real-time Firestore Stream Listener
  useEffect(() => {
    const unsubscribe = firestore()
      .collection('transcripts')
      .orderBy('createdAt', 'desc') // Keeps newest voice entries at the top
      .onSnapshot(
        querySnapshot => {
          const transcriptsList: any[] = [];
          if (querySnapshot) {
            querySnapshot.forEach(documentSnapshot => {
              transcriptsList.push({
                ...documentSnapshot.data(),
                id: documentSnapshot.id,
              });
            });
          }
          setCloudTranscripts(transcriptsList);
        },
        error => {
          console.error('Error listening to Firestore: ', error);
        }
      );

    // Unsubscribe from live updates when the component unmounts
    return () => unsubscribe();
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
    const errorString = e.error?.message || '';
    
    // Catch common speech timeout engine codes (like error code 7) gracefully
    if (errorString.includes('7') || errorString.toLowerCase().includes('no match')) {
      setErrorStatus("Didn't catch that. Tap 'Start Recording' and try again!");
    } else {
      setErrorStatus(errorString || 'An error occurred during recognition.');
    }
    setIsListening(false);
  };

  // Dual-Channel Upload Pipeline: Firestore + Google Sheets (via Apps Script)
  const saveToCloudChannels = async (textToUpload: string) => {
    if (!textToUpload || !textToUpload.trim()) return;
    const cleanText = textToUpload.trim();
    
    // ------------------------------------------------------------
    // CHANNEL 1: Write to Firestore (Keeps phone UI historical list working)
    // ------------------------------------------------------------
    try {
      await firestore()
        .collection('transcripts')
        .add({
          text: cleanText,
          createdAt: firestore.FieldValue.serverTimestamp(),
        });
      console.log('🎉 Text successfully uploaded to Firestore!');
    } catch (error) {
      console.error('❌ Error uploading to Firestore: ', error);
      setErrorStatus('Failed to sync data to Firestore.');
    }

    // ------------------------------------------------------------
    // CHANNEL 2: Write Directly to Google Sheet (Bypassing Make.com)
    // ------------------------------------------------------------
    try {
      // ⚠️ REPLACE THIS STRING WITH YOUR DEPLOYED GOOGLE APPS SCRIPT WEB APP URL
      const GOOGLE_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzNApNe-Rtp_lbFYEaosGbx68-ooZF92VFUTCnxMHoC9J3O98Es5_y_wZ-kkQpSsqQhwA/exec';
      
      await fetch(GOOGLE_APPS_SCRIPT_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain', // Using text/plain prevents CORS issues with Apps Script Redirects
        },
        body: JSON.stringify({
          text: cleanText,
          timestamp: new Date().toISOString()
        }),
      });
      console.log('📈 Pushed directly to Google Sheet via Apps Script!');
    } catch (error) {
      console.error('❌ Error uploading to Google Sheets: ', error);
    }
  };

  const onSpeechResults = (e: SpeechResultsEvent) => {
    if (e.value && e.value.length > 0) {
      const liveText = e.value[0]; // Grab the top high-confidence text match
      setRecognizedText(liveText); 
      
      // Trigger both cloud targets in parallel
      saveToCloudChannels(liveText);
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
        <Text style={styles.label}>Live Transcript Window:</Text>
        <Text style={styles.transcriptText}>
          {recognizedText || (isListening ? 'Listening carefully...' : 'Tap Start and begin speaking...')}
        </Text>
        
        <View style={styles.divider} />
        
        <Text style={styles.label}>Cloud Database Records:</Text>
        {/* Scrollable list pulling data straight back from Firebase */}
        <FlatList
          data={cloudTranscripts}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <View style={styles.historyCard}>
              <Text style={styles.historyText}>{item.text}</Text>
              <Text style={styles.historyTime}>
                {item.createdAt?.toDate ? item.createdAt.toDate().toLocaleTimeString() : 'Syncing...'}
              </Text>
            </View>
          )}
          contentContainerStyle={styles.listContainer}
        />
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
            <View style={styles.buttonContent}>
              <Icon name="microphone" size={20} color="#ffffff" style={styles.iconStyle} />
              <Text style={styles.btnText}>Start Recording</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[styles.btn, styles.stopBtn]} onPress={stopListening}>
            <View style={styles.buttonContent}>
              <Icon name="stop" size={16} color="#ffffff" style={styles.iconStyle} />
              <Text style={styles.btnText}>Stop & Process</Text>
            </View>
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
    flex: 0.7,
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
    fontSize: 12,
    fontWeight: '700',
    color: '#9e9e9e',
    textTransform: 'uppercase',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  transcriptText: {
    fontSize: 18,
    color: '#212121',
    lineHeight: 26,
    marginBottom: 10,
  },
  divider: {
    height: 1,
    backgroundColor: '#e0e0e0',
    marginVertical: 15,
  },
  listContainer: {
    paddingBottom: 10,
  },
  historyCard: {
    backgroundColor: '#f1f3f5',
    borderRadius: 8,
    padding: 12,
    marginVertical: 6,
    borderLeftWidth: 4,
    borderLeftColor: '#1e88e5',
  },
  historyText: {
    fontSize: 15,
    color: '#333333',
    fontWeight: '500',
  },
  historyTime: {
    fontSize: 11,
    color: '#757575',
    marginTop: 4,
    textAlign: 'right',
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
    paddingHorizontal: 10,
  },
  buttonRow: {
    marginBottom: 20,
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
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconStyle: {
    marginRight: 10,
  },
  btnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
});

export default App;