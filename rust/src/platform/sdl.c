// SDL owns all window, input and stream objects on the application thread.
#include <SDL3/SDL.h>
#include <stdio.h>
static SDL_Window *window;
static SDL_Renderer *render;
static SDL_Texture *texture;
static SDL_AudioStream *stream;
static SDL_Gamepad *pad;
static SDL_Joystick *stick;
static SDL_JoystickID id;
static int axis[2];

static void disconnect_pad(void) {
    if (pad) SDL_CloseGamepad(pad);
    if (stick) SDL_CloseJoystick(stick);
    pad = NULL; stick = NULL; id = 0; axis[0] = axis[1] = 0;
}

static void connect_pad(SDL_JoystickID device) {
    if (id) return;
    if (SDL_IsGamepad(device)) pad = SDL_OpenGamepad(device);
    if (!pad) stick = SDL_OpenJoystick(device);
    if (pad || stick) id = device;
}

int kp_open(int fullscreen) {
    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_GAMEPAD | SDL_INIT_AUDIO)) return 0;
    window = SDL_CreateWindow("K Player Rust", 640, 480, fullscreen ? SDL_WINDOW_FULLSCREEN : 0);
    if (!window) return 0;
    render = SDL_CreateRenderer(window, NULL);
    if (!render) render = SDL_CreateRenderer(window, "software");
    if (!render || !SDL_SetRenderLogicalPresentation(render,640,480,SDL_LOGICAL_PRESENTATION_LETTERBOX)) return 0;
    texture = SDL_CreateTexture(render, SDL_PIXELFORMAT_RGB24, SDL_TEXTUREACCESS_STREAMING, 640, 480);
    if (!texture) return 0;
    SDL_AudioSpec spec = {SDL_AUDIO_S16LE, 2, 44100};
    stream = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL);
    if (!stream) return 0;
    fprintf(stderr,"SDL=%d video=%s render=%s audio=%s\n", SDL_GetVersion(),
        SDL_GetCurrentVideoDriver(),SDL_GetRendererName(render),SDL_GetCurrentAudioDriver());
    return 1;
}
void kp_close(void) {
    disconnect_pad();
    if (stream) SDL_DestroyAudioStream(stream);
    if (texture) SDL_DestroyTexture(texture);
    if (render) SDL_DestroyRenderer(render);
    if (window) SDL_DestroyWindow(window);
    SDL_Quit();
}
const char *kp_error(void) { return SDL_GetError(); }
int kp_draw(const void *data) {
    return SDL_UpdateTexture(texture,NULL,data,640*3) && SDL_RenderClear(render)
        && SDL_RenderTexture(render,texture,NULL,NULL) && SDL_RenderPresent(render);
}
int kp_queue(const void *data,int n) { return SDL_PutAudioStreamData(stream,data,n); }
int kp_pending(void) { return SDL_GetAudioStreamQueued(stream); }
int kp_clear(void) { return SDL_ClearAudioStream(stream); }
int kp_pause(int paused) {
    return paused ? SDL_PauseAudioStreamDevice(stream) : SDL_ResumeAudioStreamDevice(stream);
}
int kp_flush(void) { return SDL_FlushAudioStream(stream); }

// 1/2 up/down, 3/4 left/right, 5/6 B/A, 7 start, 8 select, 9/10 L/R, 11 quit.
int kp_input(void) {
    SDL_Event e;
    while (SDL_PollEvent(&e)) {
        if (e.type==SDL_EVENT_QUIT) return 11;
        if (e.type==SDL_EVENT_JOYSTICK_ADDED) connect_pad(e.jdevice.which);
        if (e.type==SDL_EVENT_JOYSTICK_REMOVED && id==e.jdevice.which) disconnect_pad();
        if (e.type==SDL_EVENT_KEY_DOWN && !e.key.repeat) {
            switch (e.key.key) {
                case SDLK_UP:return 1; case SDLK_DOWN:return 2;
                case SDLK_LEFT:return 3; case SDLK_RIGHT:return 4;
                case SDLK_RETURN:return 5; case SDLK_BACKSPACE:return 6;
                case SDLK_TAB: case SDLK_SPACE:return 7;
                case SDLK_F1:return 8; case SDLK_Q:return 9; case SDLK_E:return 10;
                case SDLK_ESCAPE:return 11; case SDLK_X:return 12; case SDLK_Y:return 13;
            }
        }
        if (pad && e.type==SDL_EVENT_GAMEPAD_BUTTON_DOWN && e.gbutton.which==id) {
            switch(e.gbutton.button) {
                case SDL_GAMEPAD_BUTTON_DPAD_UP:return 1;
                case SDL_GAMEPAD_BUTTON_DPAD_DOWN:return 2;
                case SDL_GAMEPAD_BUTTON_DPAD_LEFT:return 3;
                case SDL_GAMEPAD_BUTTON_DPAD_RIGHT:return 4;
                case SDL_GAMEPAD_BUTTON_SOUTH:return 5;
                case SDL_GAMEPAD_BUTTON_EAST:return 6;
                case SDL_GAMEPAD_BUTTON_NORTH:return 12;
                case SDL_GAMEPAD_BUTTON_WEST:return 13;
                case SDL_GAMEPAD_BUTTON_START:return 7;
                case SDL_GAMEPAD_BUTTON_BACK:return 8;
                case SDL_GAMEPAD_BUTTON_LEFT_SHOULDER:return 9;
                case SDL_GAMEPAD_BUTTON_RIGHT_SHOULDER:return 10;
            }
        }
        if ((stick && e.type==SDL_EVENT_JOYSTICK_AXIS_MOTION && e.jaxis.which==id) ||
            (pad && e.type==SDL_EVENT_GAMEPAD_AXIS_MOTION && e.gaxis.which==id)) {
            int a = pad ? e.gaxis.axis : e.jaxis.axis;
            int value = pad ? e.gaxis.value : e.jaxis.value;
            if (a<2) {
                int dir = value>20000 ? 1 : value<-20000 ? -1 : 0;
                if (dir != axis[a]) {
                    axis[a]=dir;
                    if (dir) return (a==1 ? 1 : 3) + (dir>0);
                }
            }
        }
        if (stick && e.type==SDL_EVENT_JOYSTICK_HAT_MOTION && e.jhat.which==id) {
            switch(e.jhat.value) {
                case SDL_HAT_UP:return 1; case SDL_HAT_DOWN:return 2;
                case SDL_HAT_LEFT:return 3; case SDL_HAT_RIGHT:return 4;
            }
        }
        if (stick && e.type==SDL_EVENT_JOYSTICK_BUTTON_DOWN && e.jbutton.which==id) {
            switch(e.jbutton.button) {
                case 0:return 5; case 1:return 6; case 4:return 9; case 5:return 10;
                case 2:return 13; case 3:return 12; case 8:return 8; case 9:return 7;
            }
        }
    }
    return 0;
}
#include <time.h>
int kp_clock_minutes(void) {
    time_t now = time(NULL);
    struct tm *t = localtime(&now);
    return t ? t->tm_hour*60 + t->tm_min : 0;
}

// Only used by --smoke with the dummy video driver.
int kp_test_size(int width, int height, const void *pixels) {
    if (!SDL_SetWindowSize(window,width,height)) return 0;
    SDL_PumpEvents();
    if (!kp_draw(pixels)) return 0;
    SDL_FRect bounds;
    int w, h;
    if (!SDL_GetRenderOutputSize(render,&w,&h) ||
        !SDL_GetRenderLogicalPresentationRect(render,&bounds)) return 0;
    fprintf(stderr,"layout %dx%d: %.0f %.0f %.0f %.0f\n",w,h,bounds.x,bounds.y,bounds.w,bounds.h);
    return w==width && h==height && bounds.x>=0 && bounds.y>=0 &&
        bounds.x+bounds.w<=w+1 && bounds.y+bounds.h<=h+1 &&
        SDL_fabsf(bounds.w*3-bounds.h*4)<=4 &&
        (bounds.w>=w-1 || bounds.h>=h-1);
}
