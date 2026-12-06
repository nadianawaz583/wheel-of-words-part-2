import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

export function CallOverlay() {
  const {
    activeCall,
    acceptIncomingCall,
    rejectIncomingCall,
    hangupCall,
    localStream,
    remoteStream,
  } = useApp();

  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!activeCall?.startedAt) {
      setElapsed(0);
      return;
    }
    const iv = setInterval(() => {
      setElapsed(Math.floor((Date.now() - activeCall.startedAt!) / 1000));
    }, 1000);
    return () => clearInterval(iv);
  }, [activeCall?.startedAt]);

  if (!activeCall) return null;

  const toggleMic = () => {
    localStream?.getAudioTracks().forEach(t => { t.enabled = muted; });
    setMuted(m => !m);
  };

  const toggleCam = () => {
    localStream?.getVideoTracks().forEach(t => { t.enabled = camOff; });
    setCamOff(c => !c);
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-[80] bg-zinc-950/95 backdrop-blur-md flex flex-col items-center justify-between p-6 text-white">
      <div className="text-center space-y-1 pt-4">
        <p className="text-xs uppercase tracking-wider text-zinc-400">
          {activeCall.callType === 'voice' ? 'Voice Call' : 'Video Call'}
        </p>
        <h3 className="text-2xl font-bold">{activeCall.peer.displayName}</h3>
        <p className="text-sm text-zinc-400 font-mono-num">
          {activeCall.status === 'ringing'
            ? 'Incoming call...'
            : activeCall.status === 'dialing'
            ? 'Ringing...'
            : `${mm}:${ss}`}
        </p>
      </div>

      {/* Video Stage */}
      <div className="relative w-full max-w-2xl flex-1 my-6 rounded-3xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center">
        {remoteStream && activeCall.callType !== 'voice' ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted={!speakerOn}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center gap-4">
            <Avatar src={activeCall.peer.avatarUrl} name={activeCall.peer.displayName} size="xl" />
            <span className="text-sm text-zinc-400">@{activeCall.peer.username}</span>
          </div>
        )}

        {localStream && activeCall.callType !== 'voice' && !camOff && (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-4 right-4 w-32 h-44 rounded-2xl object-cover border-2 border-zinc-700 shadow-lg"
          />
        )}
      </div>

      {/* Call Controls */}
      {activeCall.status === 'ringing' ? (
        <div className="flex items-center gap-6 pb-6">
          <button
            type="button"
            onClick={rejectIncomingCall}
            className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center"
            title="Decline"
          >
            <PhoneOff className="w-7 h-7" />
          </button>
          <button
            type="button"
            onClick={acceptIncomingCall}
            className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center"
            title="Accept"
          >
            <Phone className="w-7 h-7" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-4 pb-6">
          <button
            type="button"
            onClick={toggleMic}
            className={`w-12 h-12 rounded-full flex items-center justify-center ${muted ? 'bg-zinc-700' : 'bg-zinc-800'}`}
            title="Mute microphone"
          >
            {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
          {activeCall.callType !== 'voice' && (
            <button
              type="button"
              onClick={toggleCam}
              className={`w-12 h-12 rounded-full flex items-center justify-center ${camOff ? 'bg-zinc-700' : 'bg-zinc-800'}`}
              title="Toggle camera"
            >
              {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSpeakerOn(s => !s)}
            className="w-12 h-12 rounded-full bg-zinc-800 flex items-center justify-center"
            title="Toggle speaker"
          >
            {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={hangupCall}
            className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center"
            title="End call"
          >
            <PhoneOff className="w-6 h-6" />
          </button>
        </div>
      )}
    </div>
  );
}
